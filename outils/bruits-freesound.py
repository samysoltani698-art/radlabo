# Télécharge, découpe et met au même volume les vrais bruits choisis dans bruits-choix.txt, puis écrit js/bruitsListe.js et sons/SOURCES.txt.
# Tous viennent de freesound.org par le jeu de données FSD50K, et seuls les sons du domaine public (CC0) sont acceptés.
# python3 outils/bruits-freesound.py DOSSIER   (DOSSIER garde les téléchargements ; il faut numpy et ffmpeg)
import json, os, subprocess, sys, urllib.request, numpy as np
T = 44100; BASE = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/'
ici = os.path.dirname(os.path.abspath(__file__)); racine = os.path.join(ici, '..'); cache = sys.argv[1]; os.makedirs(cache, exist_ok=True)
def fichier(chemin):
    p = os.path.join(cache, os.path.basename(chemin))
    if not os.path.exists(p) or not os.path.getsize(p):
        with urllib.request.urlopen(BASE + chemin) as r: d = r.read()
        open(p, 'wb').write(d)
    return p
def env(x, s=.01): w = int(s * T); n = len(x) // w; return np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12)
def lisser(e, n): return np.sqrt(np.convolve(e ** 2, np.ones(n) / n, 'same'))
def bornes(x, dur, q): # début et fin, en centièmes de seconde, du meilleur passage
    e = env(x); n = len(e); D = int(dur * 100)
    if q == 'ambiance': # le passage le plus régulier
        if n <= D: return 0, n
        l = np.log(lisser(e, 30) + 1e-6); note = lambda a: l[a:a + D].std() - .15 * l[a:a + D].mean() + (.1 if a < 50 or a + D > n - 50 else 0)
        a = min(range(0, n - D + 1, 25), key=note); return a, a + D
    fond = np.percentile(e, 8)
    if q == 'pic': # autour du moment le plus fort
        g = lisser(e, 15); p = int(g.argmax()); a = max(0, p - int(D * .55)); z = min(n, a + D); s = max(.03 * g.max(), 1.5 * fond) if fond < .3 * g.max() else 0
        while a < p and g[a] < s: a += 1
        while z > p + 5 and g[z - 1] < s: z -= 1
        return a, z
    l = lisser(e, 3); m = l.max(); p = int(np.argmax(l >= .6 * m)); p += int(l[p:p + 15].argmax()); s = max(.07 * l[p], min(2 * fond, .35 * l[p])); a = p; creux = 0
    while a > 0 and p - a < D * .6: # remonte au début du geste
        creux = creux + 1 if l[a] < s else 0
        if creux >= 3: a += 3; break
        a -= 1
    a = max(0, a - 1); z = min(n, a + D); s = max(.012 * m, min(1.3 * fond, .2 * m)); c = 0
    for i in range(p, z): # s'arrête quand le son est fini
        c = c + 1 if l[i] < s else 0
        if c >= 35: return a, i - 28
    return a, z
def passe_haut(x, f=30): X = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / T); return np.fft.irfft(X * (q / f) ** 2 / np.sqrt(1 + (q / f) ** 4), len(x))
def preparer(x, dur, q):
    a, z = bornes(x, dur, 'attaque' if q == 'envers' else q); w = T // 100; naturel = z - a < dur * 100 - 2; x = passe_haut(x)[a * w:z * w].copy(); n = len(x)
    if q == 'ambiance': i, o = 1, 1.5
    elif q == 'pic': i, o = min(.25, n / T * .15), min(.5, n / T * .25)
    elif q == 'fin': i, o = .03, .05
    else: i, o = .003, .06 if naturel else min(1.2, n / T * .3)
    if q == 'envers': i, o = .004, min(1, n / T * .4)
    i, o = int(i * T), int(min(o, n / T / 2) * T); x[:i] *= np.linspace(0, 1, i); x[-o:] *= np.cos(np.linspace(0, np.pi, o)) * .5 + .5
    if q == 'envers': x = x[::-1].copy()
    e = lisser(env(x), 30).max() if n > .35 * T else 0; k = .9 / np.abs(x).max(); return x * (min((.1 if q == 'ambiance' else .2) / e, k) if e else k)
if __name__ == '__main__':
    infos = {}
    for s in 'dev', 'eval':
        for k, v in json.load(open(fichier(f'metadata/{s}_clips_info_FSD50K.json'))).items(): infos[k] = dict(v, lot=s)
    liste, rayon, sources, total = {}, None, [], 0
    for l in open(os.path.join(ici, 'bruits-choix.txt')):
        l = l.strip()
        if not l or l[0] == '#': continue
        if l[0] == '@': rayon = liste[l[1:]] = {}; continue
        nom, f, num, dur, q = l.split('|'); m = infos[num]; assert 'publicdomain/zero' in m['license'], l
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', fichier(f"clips/{m['lot']}/{num}.wav"), '-ac', '1', '-ar', str(T), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        x = np.frombuffer(r, np.float32).astype(float); x = preparer(x - x.mean(), float(dur), q); p = os.path.join(racine, 'sons', f + '.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(T), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', p], input=x.astype(np.float32).tobytes(), check=True)
        rayon[nom] = [f, 'fin' if q == 'envers' else 'attaque' if q == 'ambiance' else q]; total += os.path.getsize(p); sources.append(f"{f}.mp3 : « {m['title']} », {m['uploader']}, freesound.org/s/{num}")
        e = np.array([c.max() for c in np.array_split(np.pad(env(x), (0, 24)), 24)]); print(f"{f:22s}{len(x) / T:5.1f}s max {abs(x).max():.2f} {''.join(' .:-=+*#%@'[min(9, int(v / e.max() * 9.9))] for v in e)}")
    o = '// Écrit par outils/bruits-freesound.py : ne pas modifier à la main. nom : [fichier de sons/, ce qui tombe sur l\'instant visé]\nexport const LISTE = ' + json.dumps(liste, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"').replace(':{', ':{\n  ') + ';\n'
    open(os.path.join(racine, 'js', 'bruitsListe.js'), 'w').write(o)
    open(os.path.join(racine, 'sons', 'SOURCES.txt'), 'w').write('Vrais enregistrements de freesound.org, tous dans le domaine public (Creative Commons Zero, CC0 1.0), merci à leurs auteurs.\nRepris du jeu de données FSD50K (Fonseca et al., 2020), découpés, parfois retournés, et mis au même volume par outils/bruits-freesound.py.\n\n' + '\n'.join(sources) + '\n')
    print(len(sources), 'sons,', total // 1024, 'Ko')
