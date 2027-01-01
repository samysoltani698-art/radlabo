// Sauvegarde sur l'appareil (IndexedDB). Rien ne part sur Internet.
let base;

function ouvrir() {
  base ??= new Promise((ok, ko) => {
    const d = indexedDB.open('radlabo', 1);
    d.onupgradeneeded = () => {
      d.result.createObjectStore('projets', { keyPath: 'id' });
      d.result.createObjectStore('sons', { keyPath: 'id' });
    };
    const m = setTimeout(() => ko(new DOMException('ouverture sans réponse', 'TimeoutError')), 5000);
    d.onsuccess = () => { clearTimeout(m); const db = d.result; db.onclose = oublier; db.onversionchange = () => { db.close(); oublier(); }; ok(db); };
    d.onerror = () => { clearTimeout(m); ko(d.error); };
  });
  return base;
}

const oublier = () => { base = undefined; };
// Après une longue pause, un iPhone peut couper l'accès à la sauvegarde sans prévenir : on repart d'un accès neuf.
let cacheLe = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cacheLe = Date.now(); return; }
  if (base && cacheLe && Date.now() - cacheLe > 15000) { base.then(db => db.close(), () => {}); oublier(); }
});
const PERDU = ['InvalidStateError', 'UnknownError', 'TimeoutError', 'AbortError'];
async function operation(...a) {
  try { return await tenter(...a); }
  catch (e) { if (!PERDU.includes(e?.name)) { oublierSiRate(); throw e; } console.info('sauvegarde rouverte', e.name); oublier(); return tenter(...a); }
}
const oublierSiRate = () => base?.catch(oublier);
async function tenter(magasin, mode, action) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const t = db.transaction(magasin, mode);
    const r = action(t.objectStore(magasin));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => ko(t.error);
  });
}

export const lire = (magasin, id) => operation(magasin, 'readonly', s => s.get(id));
export const ecrire = (magasin, objet) => operation(magasin, 'readwrite', s => s.put(objet));
export const lister = magasin => operation(magasin, 'readonly', s => s.getAll());
export const effacer = (magasin, id) => operation(magasin, 'readwrite', s => s.delete(id));

// Efface les sons qui ne servent plus à aucun projet (après des suppressions).
export async function nettoyer(gardes) {
  const projets = await operation('projets', 'readonly', s => s.getAll()), utiles = new Set(gardes);
  for (const pr of projets) for (const p of pr.pistes) for (const m of p.morceaux) utiles.add(m.son);
  for (const id of await operation('sons', 'readonly', s => s.getAllKeys())) if (!id.startsWith('prise-') && !id.startsWith('ech-') && !id.startsWith('duo-') && !utiles.has(id)) await effacer('sons', id);
}

// Morceaux d'une prise en cours, écrits au fur et à mesure pour survivre à un plantage.
const bornes = () => IDBKeyRange.bound('prise-', 'prise-\uffff');
export const lirePrises = () => operation('sons', 'readonly', s => s.getAll(bornes()));
export const effacerPrises = () => operation('sons', 'readwrite', s => s.delete(bornes()));

// « Mes sons » : gardés tant que l'utilisateur ne les retire pas, même si aucun projet ne s'en sert.
export const listerMesSons = () => operation('sons', 'readonly', s => s.getAll(IDBKeyRange.bound('ech-', 'ech-\uffff')));

// Ce que chaque duo a déjà échangé : « duo- » suivi de l'identifiant du projet.
export const listerDuos = () => operation('sons', 'readonly', s => s.getAll(IDBKeyRange.bound('duo-', 'duo-\uffff')));

// Demande au navigateur de ne pas effacer les projets quand il manque de place.
export const proteger = () => navigator.storage?.persist?.().catch(() => false);

export const toutEffacer = async () => { for (const m of ['projets', 'sons']) await operation(m, 'readwrite', s => s.clear()); };
