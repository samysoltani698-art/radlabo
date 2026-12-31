// Vérifie les règles du serveur : qui peut faire quoi. Lancer : node tests/serveur.mjs
import assert from 'node:assert/strict';
import { adresse, base, comme, etat, installer, serveur } from './faux-supabase.mjs';
const ok = t => console.log('✓', t);
const un = Object.values(await installer())[0]; assert.match(un, /^[A-HJ-NP-Z2-9]{10}$/); assert.equal(Object.values(await installer())[0], un); ok('installation, relançable sans rien changer');
const appel = async (chemin, corps, jeton, methode = 'POST', type = 'application/json') => { const r = await fetch(adresse + chemin, { method: methode, headers: { apikey: 'cle-publique', 'content-type': type, ...(jeton && { authorization: 'Bearer ' + jeton }) }, body: Buffer.isBuffer(corps) ? corps : JSON.stringify(corps) }), t = await r.text(); return { s: r.status, d: t && JSON.parse(t) }; };
const f = async (nom, x, j) => { const r = await appel('/rest/v1/rpc/' + nom, x, j); if (r.s !== 200) throw new Error(r.d.message); return r.d; };
const inscrire = (pseudo, invitation, plus) => appel('/auth/v1/signup', { email: pseudo.toLowerCase() + '@x.fr', password: 'motdepasse', data: { pseudo, invitation, ...plus } });
/* invitations */
assert.equal((await inscrire('Pirate', 'AAAAAAAAAA')).s, 500); assert.equal((await inscrire('Pirate')).s, 500);
const chef = (await inscrire('Chef', un.toLowerCase().replace(/(.{5})/, '$1-'))).d; assert(chef.access_token); assert.equal((await inscrire('Autre', un)).s, 500);
assert.equal((await f('moi', {}, chef.access_token)).admin, true); assert.match(Object.values(await installer())[0], /à jour/);
const inviter = () => f('inviter', {}, chef.access_token);
const c1 = await inviter(); assert.equal(await f('verifier_invitation', { p_code: c1, p_pseudo: 'chef' }), 'pseudo'); assert.equal(await f('verifier_invitation', { p_code: 'X', p_pseudo: 'Zed' }), 'code'); assert.equal(await f('verifier_invitation', { p_code: c1, p_pseudo: 'Lina' }), 'ok');
const lina = (await inscrire('Lina', c1, { admin: true, couleur: 3 })).d, max = (await inscrire('Max', await inviter())).d; assert.equal((await f('moi', {}, lina.access_token)).admin, false);
const vieux = await inviter(); await base.query('update prive.invitations set expire = now() where code = $1', [vieux]); assert.equal((await inscrire('Tard', vieux)).s, 500);
assert.equal((await appel('/auth/v1/signup', { email: 'autre@x.fr', password: 'motdepasse', data: { pseudo: 'Triche', invitation: await inviter() } })).s, 500); ok('sans code valable, pas de compte ; un code ne sert qu\'une fois');
/* rien sans compte */
const id = '00000000-0000-0000-0000-000000000000';
for (const [n, x] of Object.entries({ fil: { p_genre: 'son' }, moi: {}, publier: { p_genre: 'discussion', p_texte: 'x' }, commentaires: { p_id: id }, inviter: {}, liste_membres: {}, mes_fichiers: {}, supprimer_mon_compte: {} })) await assert.rejects(f(n, x), /permission denied/, n);
for (const [n, x] of Object.entries({ inviter: {}, liste_membres: {}, liste_signalements: {}, suspendre: { p_id: id, p_oui: true }, code_de_secours: { p_id: id }, classer_signalement: { p_id: id } })) await assert.rejects(f(n, x, lina.access_token), /Réservé/, n);
for (const qui of [null, lina.user.id]) for (const t of ['membres', 'invitations', 'secours', 'publications', 'signalements']) await assert.rejects(comme(qui, x => x.query('select * from prive.' + t)), /permission denied/);
for (const n of ['hasard', 'moi']) await assert.rejects(comme(lina.user.id, x => x.query(`select prive.${n}()`)), /permission denied/);
assert.equal((await base.query("select count(*)::int n from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('anon', oid, 'execute')")).rows[0].n, 2); ok('rien d\'accessible sans compte, outils admin réservés, tables illisibles');
/* fichiers */
const L = lina.user.id, son = L + '/a.mp3', mp3 = Buffer.alloc(5000), envoyer = (n, j, b = mp3) => appel('/storage/v1/object/sons/' + n, b, j, 'POST', 'audio/mpeg');
assert.equal((await envoyer(son, max.access_token)).s, 403); assert.equal((await envoyer(son)).s, 403); assert.equal((await envoyer(son, lina.access_token)).s, 200); assert.equal((await envoyer(L + '/gros.mp3', lina.access_token, Buffer.alloc(2100000))).s, 413);
const signer = async j => (await appel('/storage/v1/object/sign/sons', { expiresIn: 9, paths: [son] }, j)).d[0].signedURL; assert(await signer(max.access_token)); assert(!await signer());
await appel('/storage/v1/object/sons', { prefixes: [son] }, max.access_token, 'DELETE'); assert(etat.fichiers.has(son));
await assert.rejects(f('publier', { p_genre: 'son', p_texte: 'vol', p_fichier: son, p_duree: 5 }, max.access_token), /pas arrivé/); await assert.rejects(f('publier', { p_genre: 'son', p_texte: 'vide', p_fichier: L + '/rien.mp3', p_duree: 5 }, lina.access_token), /pas arrivé/); ok('chacun n\'envoie et n\'efface que ses propres sons');
/* publications */
const pub = await f('publier', { p_genre: 'son', p_texte: ' Mon son ', p_etiquette: 'Démo', p_fichier: son, p_duree: 5, p_onde: '0159' }, lina.access_token);
await assert.rejects(f('publier', { p_genre: 'discussion', p_texte: '   ' }, max.access_token)); await assert.rejects(f('publier', { p_genre: 'son', p_texte: 'x' }, max.access_token));
assert.equal(await f('aimer', { p_id: pub, p_oui: true }, max.access_token), 1); assert.equal(await f('aimer', { p_id: pub, p_oui: true }, max.access_token), 1); assert.equal(await f('aimer', { p_id: pub, p_oui: true }, chef.access_token), 2);
const com = await f('commenter', { p_id: pub, p_texte: '<b>lourd</b>' }, max.access_token), [x] = await f('fil', { p_genre: 'son' }, max.access_token); assert.deepEqual([x.texte, x.likes, x.aime, x.commentaires, x.pseudo, x.onde], ['Mon son', 2, true, 1, 'Lina', '0159']); assert.equal(await f('aimer', { p_id: pub, p_oui: false }, max.access_token), 1);
await assert.rejects(f('supprimer_publication', { p_id: pub }, max.access_token), /n'existe plus/); await assert.rejects(f('supprimer_commentaire', { p_id: com }, lina.access_token), /n'existe plus/); ok('likes sans doublon, commentaires, suppression réservée à l\'auteur');
for (let i = 0; i < 17; i++) await f('publier', { p_genre: 'discussion', p_texte: 'n' + i }, lina.access_token);
const p1 = await f('fil', { p_genre: 'discussion' }, max.access_token), p2 = await f('fil', { p_genre: 'discussion', p_avant: p1.at(-1).cree }, max.access_token); assert.deepEqual([...p1, ...p2].map(y => y.texte), Array.from({ length: 17 }, (_, i) => 'n' + (16 - i)));
for (let i = 0; i < 2; i++) await f('publier', { p_genre: 'discussion', p_texte: 'z' }, lina.access_token); await assert.rejects(f('publier', { p_genre: 'discussion', p_texte: 'trop' }, lina.access_token), /demain/); ok('fil page par page, limite anti-abus');
/* modération */
await f('signaler', { p_publication: pub, p_commentaire: null, p_raison: 'Droits' }, max.access_token); await f('signaler', { p_publication: pub, p_commentaire: null, p_raison: 'Encore' }, max.access_token); await f('signaler', { p_publication: null, p_commentaire: com, p_raison: 'Insulte' }, lina.access_token);
const s = await f('liste_signalements', {}, chef.access_token); assert.deepEqual(s.map(y => [y.raison, y.pseudo]), [['Droits', 'Lina'], ['Insulte', 'Max']]); await f('classer_signalement', { p_id: s[0].id }, chef.access_token); assert.equal((await f('moi', {}, chef.access_token)).signalements, 1);
await f('suspendre', { p_id: max.user.id, p_oui: true }, chef.access_token); await assert.rejects(f('fil', { p_genre: 'son' }, max.access_token), /suspendu/); assert(!await signer(max.access_token)); assert.equal((await f('commentaires', { p_id: pub }, lina.access_token)).length, 0); await assert.rejects(f('suspendre', { p_id: chef.user.id, p_oui: true }, chef.access_token), /Impossible/); await f('suspendre', { p_id: max.user.id, p_oui: false }, chef.access_token); ok('signalements et suspension');
/* mot de passe et suppression */
const sec = await f('code_de_secours', { p_id: L }, chef.access_token), nv = (c, m = 'nouveaumdp') => f('nouveau_mot_de_passe', { p_pseudo: 'lina', p_code: c, p_mdp: m }); assert.equal(await nv('FAUX'), false); assert.equal(await nv(sec, 'court'), false); assert.equal(await nv(sec), true); assert.equal(await nv(sec), false);
const entrer = m => appel('/auth/v1/token?grant_type=password', { email: 'lina@x.fr', password: m }); assert.equal((await entrer('motdepasse')).s, 400); assert.equal((await entrer('nouveaumdp')).s, 200);
await assert.rejects(f('supprimer_mon_compte', {}, chef.access_token), /seul administrateur/); assert.deepEqual(await f('mes_fichiers', {}, lina.access_token), [son]); await appel('/storage/v1/object/sons', { prefixes: [son] }, lina.access_token, 'DELETE'); assert(!etat.fichiers.has(son));
await f('supprimer_mon_compte', {}, lina.access_token); assert.equal((await base.query("select (select count(*) from prive.publications) + (select count(*) from prive.commentaires) + (select count(*) from auth.users where email = 'lina@x.fr') n")).rows[0].n, 0); ok('code de secours, compte supprimé avec tout son contenu');
/* Google : un compte sans invitation n'ouvre rien */
const nouveau = async (mail, app) => (await base.query('insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id', [mail, { invitation: 'X', provider: 'google' }, app])).rows[0].id;
await assert.rejects(nouveau('t@x.fr', { provider: 'email' }), /invitation/); await assert.rejects(nouveau('t@x.fr', null), /invitation/); const g = await nouveau('t@x.fr', { provider: 'google' }), gf = (sql, x = []) => comme(g, t => t.query(sql, x)).then(r => Object.values(r.rows[0] || {})[0]);
assert.equal(await gf('select public.moi()'), null); for (const n of ["fil('son')", "publier('discussion', 'x')", 'inviter()', 'liste_membres()']) await assert.rejects(gf('select public.' + n)); assert.equal((await comme(g, t => t.query('select * from storage.objects'))).rows.length, 0);
const cg = await inviter(), rej = (c, n) => gf('select public.rejoindre($1, $2, 1)', [c, n]); await assert.rejects(rej('FAUX', 'Gigi'), /pas valable/); await assert.rejects(rej(cg, 'chef'), /déjà pris/); await assert.rejects(rej(cg, 'é'), /Pseudo/); await rej(cg, 'Gigi'); assert.equal((await gf('select public.moi()')).pseudo, 'Gigi');
const g2 = await nouveau('u@x.fr', { provider: 'google' }); await assert.rejects(comme(g2, t => t.query('select public.rejoindre($1, $2, 1)', [cg, 'Zoe'])), /pas valable/); await assert.rejects(f('code_de_secours', { p_id: g }, chef.access_token), /Google/); await assert.rejects(comme(null, t => t.query("select public.rejoindre('a', 'bbb')")), /permission denied/); ok('compte Google : rien sans invitation, code à usage unique');
serveur.close(); await base.close();
