# Prépare les vrais bruitages de sons/ à partir d'enregistrements du domaine public (CC0).
# python3 outils/bruits.py DOSSIER   (DOSSIER contient « vcsl », une copie de sgossner/VCSL, et « sp », les .flac de sonic-pi/etc/samples)
import subprocess, sys, os, glob, numpy as np
T = 44100; src = sys.argv[1]; ou = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sons')
def lire(nom, a=0, d=None):
    f = glob.glob(f'{src}/sp/{nom}.flac') or [p for p in glob.glob(f'{src}/vcsl/**/{glob.escape(nom)}', recursive=True)]
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f[0], '-ac', '2', '-ar', str(T), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(r, np.float32).reshape(-1, 2).astype(float); return x[int(a * T):None if d is None else int((a + d) * T)].copy()
def env(x, s=.03): w = int(s * T); return np.sqrt(np.convolve((x ** 2).mean(1), np.ones(w) / w, 'same'))
def fondu(x, a=.005, z=.05):
    n = min(len(x), int(a * T)); x[:n] *= np.linspace(0, 1, n)[:, None]; n = min(len(x), int(z * T)); x[-n:] *= (np.cos(np.linspace(0, np.pi, n)) * .5 + .5)[:, None]; return x
def monte(x, p=2.2): return x * (np.linspace(.03, 1, len(x)) ** p)[:, None]
def envers(x): return x[::-1].copy()
def autour(nom, avant, apres): x = lire(nom); k = env(x).argmax(); return x[max(0, k - int(avant * T)):k + int(apres * T)].copy()
def sec(x): k = np.argmax(np.abs(x).max(1) > .05 * np.abs(x).max()); return x[max(0, k - 60):]
def espace(x, queue=1.6, force=.35): # réverbération, pour que le son ne s'arrête pas net
    g = np.random.default_rng(4); n = int(queue * T); ir = g.standard_normal((n, 2)) * np.exp(-np.arange(n) / T * 6.9 / queue)[:, None]; ir /= np.sqrt((ir ** 2).sum(0)); N = len(x) + n; m = 1 << (N - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, m, 0) * np.fft.rfft(ir, m, 0), m, 0)[:N]; y *= force; y[:len(x)] += x; return y
SONS = {
  'montee-cymbale': lambda: fondu(autour('susCymb1_cresc_4s.wav', 3.5, 2.2), .05, 1.6),
  'montee-cymbale-courte': lambda: fondu(autour('susCymb1_cresc_2s.wav', 1.25, 1.8), .05, 1.3),
  'montee-cymbale-longue': lambda: fondu(autour('susCymb2_cresc_7s.wav', 6, 2.4), .05, 1.8),
  'roulement-caisse': lambda: fondu(monte(lire('Snare2_rollSN_v5_rr2_Mid.wav', .4, 3.6)), .02, .03),
  'roulement-timbale': lambda: fondu(monte(lire('Timpani3_Roll_v5_rr1_Sum.wav', .6, 3.6), 1.8), .02, .06),
  'roulement-grosse-caisse': lambda: fondu(autour('bassdrum_cresc_short.wav', 4.2, 2), .05, 1.5),
  'cymbale-envers': lambda: fondu(envers(sec(lire('cymbal_crash2_fff1.wav'))[:int(2.8 * T)]), .4, .012),
  'gong-envers': lambda: fondu(envers(sec(lire('gong_fff.wav'))[:int(4 * T)]), .6, .012),
  'carillon-montant': lambda: fondu(lire('windchimes_asc1.wav', 0, 5), .02, 2),
  'caisse': lambda: fondu(sec(lire(CAISSE))[:int(.5 * T)], .001, .25),
  'souffle-sombre': lambda: fondu(lire('ambi_dark_woosh'), .02, .6),
  'souffle': lambda: fondu(lire('ambi_swoosh'), .01, .2),
  'souffle-rapide': lambda: fondu(lire('perc_swoosh'), .005, .1),
  'souffle-eclair': lambda: fondu(espace(lire('perc_swash'), .8, .25), .002, .3),
  'platine-freinee': lambda: fondu(lire('vinyl_backspin'), .002, .02),
  'rembobinage': lambda: fondu(lire('vinyl_rewind'), .01, .02),
  'scratch': lambda: fondu(lire('vinyl_scratch'), .002, .01),
  'carillon-descendant': lambda: fondu(lire('windchimes_desc1.wav', 0, 6), .02, 2),
  'crash': lambda: fondu(sec(lire('cymbal_crash1_ff3.wav'))[:int(4.5 * T)], .0005, 2.5),
  'splash': lambda: fondu(sec(lire('drum_splash_hard')), .0005, .5),
  'boum-cinema': lambda: fondu(lire('misc_cineboom'), .01, 1),
  'gong': lambda: fondu(sec(lire('gong_fff.wav'))[:int(7 * T)], .0005, 4),
  'grosse-caisse': lambda: fondu(sec(lire('bassdrum_hit_ff.wav'))[:int(4 * T)], .0005, 2.2),
  'boum-grave': lambda: fondu(espace(np.tanh(2.5 * sec(lire('bd_boom'))), 1.5, .2), .0005, .8),
  'porte': lambda: fondu(espace(sec(lire('perc_door')), 1.2, .2), .0005, .6),
}
CAISSE = 'Snare3M_HitSN_v5_rr1_Mid.wav'
if __name__ == '__main__':
    os.makedirs(ou, exist_ok=True); total = 0
    for nom, f in SONS.items():
        x = f(); x -= x.mean(0); k = min((.42 if nom == 'boum-grave' else .2) / env(x, .3).max(), .9 / np.abs(x).max()) if len(x) > .35 * T else .9 / np.abs(x).max(); x *= k
        p = f'{ou}/{nom}.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(T), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', '-map_metadata', '-1', p], input=x.astype(np.float32).tobytes(), check=True)
        e = env(x); total += os.path.getsize(p); s = np.array([c.max() for c in np.array_split(e, 24)])
        print(f"{nom:26s}{len(x) / T:5.2f}s pic {e.argmax() / T:5.2f} max {abs(x).max():.2f} gain x{k:6.1f} {os.path.getsize(p) // 1024:4d} Ko  {''.join(' .:-=+*#%@'[min(9, int(v / s.max() * 9.9))] for v in s)}")
    print(total // 1024, 'Ko')
