// Autotune en direct, avec le moins de retard possible : la voix est relue un peu plus vite ou plus lentement,
// en sautant pile une vibration quand la lecture s'écarte trop du présent.
const TAILLE = 8192;
class Direct extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    this.son = new Float32Array(TAILLE); this.e = 0; // e : prochain échantillon à écrire
    this.D = Math.max(1, Math.floor(sampleRate / 11000)); this.fd = sampleRate / this.D;
    this.W = Math.round(this.fd * .018); this.max = Math.ceil(this.fd / 72); this.min = Math.floor(this.fd / 900);
    this.dif = new Float32Array(this.max + 2); this.bas = new Float32Array(this.W + this.max + 2);
    this.periode = sampleRate / 150; this.m = NaN; this.muet = 0; this.cible = null; this.tient = 0; this.doute = 0;
    this.c = 0; this.r = 1; this.d = 40; this.vieux = 0; this.fondu = 0; this.long = 1;
    this.gain = Math.min(o.gain ?? 6, o.max ?? 6); this.max_gain = o.max ?? 6; this.fixe = !!o.fixe; this.force = 0; this.coince = 0; this.tour = 0; this.fuite = o.fuite || 0;
    this.retards = 0; this.nb = 0;
    this.regler(o); this.port.onmessage = ({ data }) => (data === 'retard' ? this.port.postMessage({ retard: this.retards / this.nb / sampleRate }) : this.regler(data));
  }
  regler({ permises, cents, force, vitesse }) { this.permises = permises; this.deca = (cents || 0) / 100; this.puissance = force; this.vitesse = vitesse; }
  proche(m) {
    let r = Math.round(m), e = 9;
    for (let s = Math.floor(m) - 6; s <= m + 6; s++) if (this.permises[((s % 12) + 12) % 12] && Math.abs(s - m) < e) { e = Math.abs(s - m); r = s; }
    return r;
  }
  // Hauteur de la voix sur les toutes dernières millisecondes.
  ecouter() {
    const { D, W, max, min, dif, bas, son } = this, n = W + max + 2;
    let nrj = 0;
    for (let k = 0; k < n; k++) { let s = 0; const p = this.e - 1 - k * D; for (let j = 0; j < 2 * D; j++) s += son[(p - j) & (TAILLE - 1)]; bas[k] = s; if (k < W) nrj += s * s; }
    nrj = Math.sqrt(nrj / W) / (2 * D);
    if (nrj < 4e-4) return NaN;
    let somme = 0, bon = 0, creux = 0, mini = .38;
    for (let k = 1; k <= max + 1; k++) { let v = 0; for (let i = 0; i < W; i++) { const y = bas[i] - bas[i + k]; v += y * y; } somme += v; dif[k] = somme ? v * k / somme : 1; }
    for (let k = Math.max(2, min); k <= max; k++) if (dif[k] <= dif[k - 1] && dif[k] < dif[k + 1]) {
      if (dif[k] < .15) { bon = k; break; }
      if (dif[k] < mini) { mini = dif[k]; creux = k; }
    }
    const k = bon || creux;
    if (!k) return NaN;
    const a = dif[k - 1], b = dif[k], c = dif[k + 1];
    return 69 + 12 * Math.log2(this.fd / (k + (a - c) / (2 * (a - 2 * b + c) || 1)) / 440);
  }
  viser() {
    let m = this.ecouter();
    const pas = 256 / sampleRate;
    // Un saut d'octave isolé est presque toujours une erreur.
    if (!isNaN(m) && !isNaN(this.m) && Math.abs(m - this.m) > 7 && this.doute < 4) { this.doute++; m = this.m; } else this.doute = 0;
    if (isNaN(m)) {
      if (++this.muet > 3) { this.m = NaN; this.cible = null; this.c = 0; } // consonne ou silence : la voix passe telle quelle
      return;
    }
    const neuf = isNaN(this.m); this.muet = 0; this.m = m;
    this.periode = sampleRate / (440 * 2 ** ((m - 69) / 12));
    const v = m - this.deca, p = this.proche(v);
    if (this.cible === null) this.cible = p;
    else if (p !== this.cible && Math.abs(v - this.cible) > Math.abs(v - p) + .25) { if ((this.tient += pas) > .025) { this.cible = p; this.tient = 0; } } else this.tient = 0;
    const ecart = Math.max(-5, Math.min(5, (this.cible - v) * this.puissance));
    this.c = !this.vitesse ? ecart : neuf ? ecart * .5 : this.c + (ecart - this.c) * (1 - Math.exp(-pas / this.vitesse));
  }
  lire(d) {
    const p = this.e - 1 - d, k = Math.floor(p), u = p - k, s = this.son, M = TAILLE - 1, a = s[(k - 1) & M], b = s[k & M], c = s[(k + 1) & M], e = s[(k + 2) & M];
    return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - e + u * (3 * (b - c) + e - a)));
  }
  process([entree], [sortie]) {
    const x = entree[0], y = sortie[0];
    let crete = 0, nrj = 0;
    if (this.tour++ % 2 === 0) this.viser();
    const but = 2 ** (this.c / 12);
    for (let i = 0; i < y.length; i++) {
      const v = x ? x[i] : 0; nrj += v * v;
      this.son[this.e & (TAILLE - 1)] = v; this.e++;
      this.r += (but - this.r) * .02;
      this.d += 1 - this.r;
      let s;
      if (this.fondu > 0) {
        this.vieux += 1 - this.r;
        const w = this.fondu-- / this.long;
        s = this.lire(Math.max(2, this.vieux)) * w + this.lire(Math.max(2, this.d)) * (1 - w);
      } else {
        const l = Math.min(200, this.periode * .5) | 0, bord = 6 + l * Math.max(0, this.r - 1) * 1.2;
        const saut = this.d < bord ? this.periode : this.d > bord + this.periode * 1.1 + 4 ? -this.periode : 0;
        s = this.lire(Math.max(2, this.d));
        if (saut) { this.vieux = this.d; this.d += saut; this.fondu = this.long = l; }
      }
      s *= this.gain;
      const a = Math.abs(s); y[i] = a <= .5 ? s : Math.sign(s) * (.5 + .3 * Math.tanh((a - .5) / .3));
      crete += y[i] * y[i];
      if (!isNaN(this.m)) { this.retards += this.d; this.nb++; }
    }
    nrj = Math.sqrt(nrj / y.length);
    this.force = Math.max(nrj, this.force * .995); // suit les passages forts
    if (!this.fixe && !isNaN(this.m) && this.force > 1e-4) {
      const voulu = .22 / this.force, g = Math.max(1, Math.min(this.max_gain, voulu));
      this.gain += (g - this.gain) * (g < this.gain ? .05 : .004);
      // Le micro entend presque autant la sortie que la voix : ce ne sont pas des écouteurs.
      this.coince = this.fuite * .35 > this.force * .15 ? this.coince + 128 / sampleRate : 0;
      if (this.coince > 1.5) { this.coince = -1e9; this.port.postMessage({ alerte: 'fuite' }); }
    }
    this.siffle = Math.sqrt(crete / y.length) > .42 ? (this.siffle || 0) + 128 / sampleRate : 0;
    if (this.siffle > 1.2) { this.gain = 0; this.fixe = true; this.siffle = 0; this.port.postMessage({ alerte: 'siffle' }); }
    if (this.tour % 32 === 0) this.port.postMessage({ note: this.cible, ecart: isNaN(this.m) ? null : this.m - this.deca - this.cible });
    return true;
  }
}
registerProcessor('direct', Direct);
