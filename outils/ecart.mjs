// À quel point deux presets sonnent différemment : 1 = à peine audible. Chaque réglage est compté en « plus petit écart que l'oreille remarque ».
const PAS = { reverb: 8, echo: 8, saturation: 9, double: 14, presence: 1.5, aigus: 1.8, graves: 1.5, chaleur: 1.5, mediums: 1.5, compression: 14, coupeHaut: 7, coupeBas: 60, chorus: 9, flanger: 8, phaser: 9, bits: 8, octaveBas: 9, octaveHaut: 8, quinte: 8, hauteur: 1, metal: 8, robot: 10, tremolo: 12, balance: 12, balai: 12, hache: 15, siffle: 40 };
const NIV = { '': 0, leger: .7, moyen: 1.6, fort: 2.6 };
export function ecart(a, b) {
  let s = 0; for (const [k, p] of Object.entries(PAS)) { const d = ((a[k] || 0) - (b[k] || 0)) / p; s += d * d; }
  s += (NIV[a.accord || ''] - NIV[b.accord || '']) ** 2;
  const r = Math.min(a.reverb || 0, b.reverb || 0), e = Math.min(a.echo || 0, b.echo || 0);
  if (a.lieu !== b.lieu) s += (Math.min(1.6, r / 14)) ** 2;
  if (a.temps !== b.temps) s += (Math.min(1.5, e / 12)) ** 2;
  if (!!a.pingpong !== !!b.pingpong) s += (Math.min(1.3, e / 14)) ** 2;
  return Math.sqrt(s);
}
