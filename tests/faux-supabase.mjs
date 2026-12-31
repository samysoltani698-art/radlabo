// Imite juste ce qu'il faut de Supabase (comptes, fonctions, fichiers) autour d'une vraie base PostgreSQL,
// pour tester serveur/installation.sql et la communauté sans toucher au vrai serveur.
// Nécessite : npm i -g @electric-sql/pglite
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
const requis = createRequire(import.meta.url), { PGlite } = requis('@electric-sql/pglite'), { pgcrypto } = requis('@electric-sql/pglite/contrib/pgcrypto');
export const base = new PGlite({ extensions: { pgcrypto } });
await base.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role proprio nologin bypassrls createrole; -- comme le « postgres » de Supabase : pas superutilisateur
create schema extensions; create schema auth; create schema storage;
create extension pgcrypto with schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, provider text, provider_id text, unique (provider, provider_id));
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security; alter table storage.objects owner to proprio; alter table storage.objects force row level security; alter table storage.buckets owner to proprio;
grant usage on schema extensions, auth, storage, public to anon, authenticated, proprio; grant create on schema public to proprio;
do $$ begin execute format('grant create on database %I to proprio', current_database()); end $$;
grant select, insert, update, delete, references, trigger on auth.users, auth.sessions, auth.identities to proprio;
grant select, insert, delete on storage.objects to anon, authenticated;
alter default privileges for role proprio in schema public grant execute on functions to anon, authenticated;`);
export const installer = async () => { await base.exec('set role proprio'); try { return (await base.exec(readFileSync(new URL('../serveur/installation.sql', import.meta.url), 'utf8'))).at(-1).rows[0]; } finally { await base.exec('reset role'); } };
const jetons = new Map(), rafraichir = new Map(), fichiers = new Map(), signes = new Map(), retours = new Map();
export const etat = { google: null, liaison: true, panne: false, appels: [], fichiers };
export const perimer = () => jetons.clear();
// Exécute sous l'identité de la personne connectée, comme le vrai serveur.
export const comme = (id, action) => base.transaction(async t => { await t.query("select set_config('request.jwt.claim.sub', $1, true)", [id || '']); await t.exec(`set local role ${id ? 'authenticated' : 'anon'}`); return action(t); });
const session = async id => { const a = randomUUID(), r = randomUUID(); jetons.set(a, id); rafraichir.set(r, id); await base.query('insert into auth.sessions (user_id) values ($1)', [id]); return { access_token: a, refresh_token: r, expires_in: 3600, user: { id } }; };
export const serveur = createServer(async (q, r) => {
  const rendre = (code, x) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(x === undefined ? '' : JSON.stringify(x)); };
  r.setHeader('access-control-allow-origin', '*'); r.setHeader('access-control-allow-headers', '*, authorization, apikey, content-type'); r.setHeader('access-control-allow-methods', '*, DELETE, PUT');
  if (q.method === 'OPTIONS') return r.end();
  if (etat.panne) return q.socket.destroy();
  const u = new URL(q.url, 'http://x'), corps = Buffer.concat(await q.toArray()), json = () => JSON.parse(corps.toString() || '{}'), p = decodeURIComponent(u.pathname);
  etat.appels.push(q.method + ' ' + p);
  try {
    if (p.startsWith('/storage/v1/object/sign/sons/')) {
      const f = signes.get(u.searchParams.get('token')); if (!f || !fichiers.has(f)) return rendre(400, { message: 'expiré' });
      const b = fichiers.get(f), m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, z = m?.[2] ? +m[2] : b.length - 1;
      r.writeHead(m ? 206 : 200, { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'content-length': z - a + 1, ...(m && { 'content-range': `bytes ${a}-${z}/${b.length}` }) }); return r.end(b.subarray(a, z + 1));
    }
    if (p.startsWith('/storage/v1/object/public/duos/')) { const b = fichiers.get(p.slice(26)); if (!b) return rendre(400, { message: 'introuvable' }); r.writeHead(200, { 'content-type': 'application/octet-stream' }); return r.end(b); }
    // Google : etat.google est la personne qui « se connecte » ; null = désactivé.
    const versGoogle = lier => { const k = randomUUID(), ou = u.searchParams.get('redirect_to'); retours.set(k, { lier, defi: u.searchParams.get('code_challenge'), g: etat.google }); return etat.refusGoogle ? `${ou}?error=${etat.refusGoogle}` : `${ou}?code=${k}`; };
    if (p === '/auth/v1/authorize') { r.writeHead(302, { location: versGoogle(null) }); return r.end(); }
    if (q.headers.apikey !== 'cle-publique') return rendre(401, { message: 'No API key' });
    const porteur = (q.headers.authorization || '').replace('Bearer ', ''), moi = jetons.get(porteur);
    if (porteur && porteur !== 'cle-publique' && !moi) return rendre(401, { message: 'JWT expired' });
    if (p === '/auth/v1/settings') return rendre(200, { external: { email: true, google: !!etat.google } });
    if (p === '/auth/v1/user/identities/authorize') return moi && etat.liaison ? rendre(200, { url: versGoogle(moi) }) : rendre(404, { error_code: 'manual_linking_disabled' });
    if (p === '/auth/v1/signup') {
      const { email, password, data } = json(); let id;
      if ((await base.query('select 1 from auth.users where email = $1', [email])).rows.length) return rendre(422, { error_code: 'user_already_exists' });
      try { id = (await base.query("insert into auth.users (email, encrypted_password, raw_user_meta_data, raw_app_meta_data) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3, jsonb_build_object('provider', 'email')) returning id", [email, password, data])).rows[0].id; }
      catch { return rendre(500, { error_code: 'unexpected_failure', msg: 'Database error saving new user' }); }
      return rendre(200, etat.confirmation ? { id } : await session(id));
    }
    if (p === '/auth/v1/token') {
      const b = json();
      if (u.searchParams.get('grant_type') === 'refresh_token') { const id = rafraichir.get(b.refresh_token); rafraichir.delete(b.refresh_token); return id && (await base.query('select 1 from auth.users where id = $1', [id])).rows.length ? rendre(200, await session(id)) : rendre(400, { error_code: 'refresh_token_not_found' }); }
      if (u.searchParams.get('grant_type') === 'pkce') {
        const x = retours.get(b.auth_code); retours.delete(b.auth_code);
        if (!x || createHash('sha256').update(b.code_verifier || '').digest('base64url') !== x.defi) return rendre(400, { error_code: 'bad_code_verifier' });
        let id = (await base.query("select user_id from auth.identities where provider = 'google' and provider_id = $1", [x.g])).rows[0]?.user_id;
        if (!id) { id = x.lier || (await base.query("insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, '{}', '{\"provider\":\"google\"}') returning id", [x.g])).rows[0].id; await base.query("insert into auth.identities (user_id, provider, provider_id) values ($1, 'google', $2)", [id, x.g]); }
        return rendre(200, await session(id));
      }
      const l = (await base.query('select id from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [b.email, b.password])).rows;
      return l.length ? rendre(200, await session(l[0].id)) : rendre(400, { error_code: 'invalid_credentials' });
    }
    if (p === '/auth/v1/logout') { jetons.delete(porteur); return rendre(204); }
    if (p.startsWith('/rest/v1/rpc/')) {
      const f = p.slice(13), a = json(), noms = Object.keys(a); if (!/^\w+$/.test(f) || noms.some(n => !/^\w+$/.test(n))) return rendre(400, {});
      const v = (await comme(moi, t => t.query(`select public.${f}(${noms.map((n, i) => `${n} => $${i + 1}`).join()}) v`, Object.values(a).map(v => (v && typeof v === 'object' ? JSON.stringify(v) : v))))).rows[0].v;
      return rendre(200, v === '' ? null : v);
    }
    if (p === '/storage/v1/object/sign/sons') {
      const l = []; for (const f of json().paths) { const vu = (await comme(moi, t => t.query("select 1 from storage.objects where bucket_id = 'sons' and name = $1", [f]))).rows.length, k = randomUUID(); if (vu) signes.set(k, f); l.push(vu ? { path: f, error: null, signedURL: `/object/sign/sons/${f}?token=${k}` } : { path: f, error: 'Either the object does not exist or you do not have access to it', signedURL: null }); }
      return rendre(200, l);
    }
    if (p === '/storage/v1/object/duos' && q.method === 'DELETE') { for (const f of json().prefixes) if ((await comme(moi, t => t.query("delete from storage.objects where bucket_id = 'duos' and name = $1 returning name", [f]))).rows.length) fichiers.delete('duos/' + f); return rendre(200, []); }
    if (p.startsWith('/storage/v1/object/duos/') && q.method === 'POST') {
      const f = p.slice(24); if (corps.length > 3e7 || q.headers['content-type'] !== 'application/octet-stream') return rendre(413, { message: 'refusé' }); if (fichiers.has('duos/' + f)) return rendre(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      await comme(moi, t => t.query("insert into storage.objects (bucket_id, name, metadata) values ('duos', $1, $2)", [f, { size: corps.length }])); fichiers.set('duos/' + f, corps); return rendre(200, { Key: 'duos/' + f });
    }
    if (p === '/storage/v1/object/sons' && q.method === 'DELETE') { for (const f of json().prefixes) if ((await comme(moi, t => t.query("delete from storage.objects where bucket_id = 'sons' and name = $1 returning name", [f]))).rows.length) fichiers.delete(f); return rendre(200, []); }
    if (p.startsWith('/storage/v1/object/sons/') && q.method === 'POST') {
      const f = p.slice(24); if (corps.length > 2e6 || q.headers['content-type'] !== 'audio/mpeg') return rendre(413, { message: 'refusé' });
      await comme(moi, t => t.query("insert into storage.objects (bucket_id, name, metadata) values ('sons', $1, $2)", [f, { size: corps.length }])); fichiers.set(f, corps); return rendre(200, { Key: 'sons/' + f });
    }
    rendre(404, {});
  } catch (e) { rendre(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }); }
});
await new Promise(ok => serveur.listen(0, ok));
export const adresse = `http://localhost:${serveur.address().port}`;
