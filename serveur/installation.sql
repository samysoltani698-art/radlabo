-- Radlabo : installe la communauté sur Supabase.
-- À coller en entier dans « SQL Editor », puis « Run ». On peut le relancer sans rien perdre.
-- Le résultat affiche le premier code d'invitation, celui de l'administrateur : ne le partage pas.
--
-- Sécurité : les tables sont dans un schéma privé que l'API n'expose pas.
-- L'application ne peut appeler que les fonctions de la fin, qui vérifient chacune les droits.

create schema if not exists prive;
revoke all on schema prive from public;
create extension if not exists pgcrypto with schema extensions;

/* ---------- tables ---------- */
create table if not exists prive.membres (
  id uuid primary key references auth.users (id) on delete cascade,
  pseudo text not null check (pseudo ~ '^[A-Za-z0-9][A-Za-z0-9_-]{1,18}[A-Za-z0-9]$'),
  couleur int not null default 0 check (couleur between 0 and 5),
  admin boolean not null default false,
  suspendu boolean not null default false,
  cree timestamptz not null default now()
);
create unique index if not exists membres_pseudo on prive.membres (lower(pseudo));

create table if not exists prive.invitations (
  code text primary key,
  admin boolean not null default false,
  cree timestamptz not null default now(),
  expire timestamptz not null default now() + interval '30 days',
  utilisee timestamptz,
  membre uuid references prive.membres (id) on delete set null
);

create table if not exists prive.secours (
  membre uuid primary key references prive.membres (id) on delete cascade,
  code text not null,
  expire timestamptz not null default now() + interval '1 day'
);

create table if not exists prive.publications (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null references prive.membres (id) on delete cascade,
  genre text not null check (genre in ('son', 'discussion')),
  texte text not null check (char_length(texte) between 1 and 1000),
  etiquette text not null default '' check (etiquette in ('', 'Morceau', 'Prod', 'Démo', 'Cherche une voix', 'Cherche une prod')),
  fichier text unique,
  duree real check (duree > 0 and duree <= 65),
  onde text not null default '' check (onde ~ '^[0-9]{0,64}$'),
  cree timestamptz not null default clock_timestamp(),
  check ((genre = 'son') = (fichier is not null)),
  check ((genre = 'son') = (duree is not null))
);
create index if not exists publications_fil on prive.publications (genre, cree desc);
create index if not exists publications_auteur on prive.publications (auteur, cree desc);

create table if not exists prive.likes (
  publication uuid not null references prive.publications (id) on delete cascade,
  membre uuid not null references prive.membres (id) on delete cascade,
  primary key (publication, membre)
);
create index if not exists likes_membre on prive.likes (membre);
-- Ajoutés ensuite : de quoi savoir ce qui est nouveau pour chacun. Ce qui existait déjà n'est pas signalé.
alter table prive.likes add column if not exists cree timestamptz not null default now();
alter table prive.membres add column if not exists vu timestamptz not null default now();

create table if not exists prive.commentaires (
  id uuid primary key default gen_random_uuid(),
  publication uuid not null references prive.publications (id) on delete cascade,
  auteur uuid not null references prive.membres (id) on delete cascade,
  texte text not null check (char_length(texte) between 1 and 500),
  cree timestamptz not null default clock_timestamp()
);
create index if not exists commentaires_publication on prive.commentaires (publication, cree);
create index if not exists commentaires_auteur on prive.commentaires (auteur, cree desc);

create table if not exists prive.signalements (
  id uuid primary key default gen_random_uuid(),
  publication uuid references prive.publications (id) on delete cascade,
  commentaire uuid references prive.commentaires (id) on delete cascade,
  auteur uuid not null references prive.membres (id) on delete cascade,
  raison text not null check (char_length(raison) between 1 and 500),
  cree timestamptz not null default now(),
  traite boolean not null default false,
  check ((publication is null) <> (commentaire is null))
);
create unique index if not exists signalements_un on prive.signalements (auteur, coalesce(publication, commentaire));
create index if not exists signalements_pub on prive.signalements (publication);
create index if not exists signalements_com on prive.signalements (commentaire);

-- Deuxième verrou : même si le schéma était exposé par erreur, rien ne serait lisible.
alter table prive.membres enable row level security;
alter table prive.invitations enable row level security;
alter table prive.secours enable row level security;
alter table prive.publications enable row level security;
alter table prive.likes enable row level security;
alter table prive.commentaires enable row level security;
alter table prive.signalements enable row level security;

/* ---------- outils internes ---------- */
-- 10 caractères tirés au hasard, sans ceux qui se ressemblent (0/O, 1/I/L).
create or replace function prive.hasard() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(o, i) % 31, 1), '')
  from (select extensions.gen_random_bytes(10) o) x, generate_series(0, 9) i;
$$;
create or replace function prive.net(code text) returns text language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;
-- Le membre connecté, ou une erreur.
create or replace function prive.moi() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare m prive.membres;
begin
  select * into m from prive.membres where id = auth.uid();
  if m.id is null then raise exception 'Connecte-toi pour continuer.'; end if;
  if m.suspendu then raise exception 'Ton compte est suspendu.'; end if;
  return m.id;
end $$;
create or replace function prive.est_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from prive.membres where id = auth.uid() and admin and not suspendu);
$$;
create or replace function prive.admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not prive.est_admin() then raise exception 'Réservé à l''administrateur.'; end if; end $$;
create or replace function prive.est_membre() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from prive.membres where id = auth.uid() and not suspendu);
$$;
-- Limites de l'offre gratuite : 40 sons par membre, 900 Mo en tout.
create or replace function prive.peut_envoyer() returns boolean language sql stable security definer set search_path = '' as $$
  select prive.est_membre()
    and (select count(*) from storage.objects where bucket_id = 'sons' and name like auth.uid()::text || '/%') < 40
    and (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'sons') < 900000000;
$$;

/* ---------- inscription : refusée sans code valable ---------- */
-- Avec un pseudo et un mot de passe, le code est vérifié ici. Avec Google, le compte est créé sans être membre :
-- il ne donne accès à rien tant que « rejoindre » n'a pas reçu un code valable.
create or replace function prive.inscrire() returns trigger language plpgsql security definer set search_path = '' as $$
declare i prive.invitations; p text := new.raw_user_meta_data ->> 'pseudo';
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'google' then return new; end if;
  select * into i from prive.invitations
    where code = prive.net(new.raw_user_meta_data ->> 'invitation') and utilisee is null and expire > now() for update;
  if i.code is null then raise exception 'invitation refusée'; end if;
  if p is null or split_part(new.email, '@', 1) <> lower(p) then raise exception 'pseudo refusé'; end if;
  insert into prive.membres (id, pseudo, couleur, admin)
    values (new.id, p, case when new.raw_user_meta_data ->> 'couleur' ~ '^[0-5]$' then (new.raw_user_meta_data ->> 'couleur')::int else 0 end, i.admin);
  update prive.invitations set utilisee = now(), membre = new.id where code = i.code;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'radlabo_inscription' and tgrelid = 'auth.users'::regclass) then
    create trigger radlabo_inscription after insert on auth.users for each row execute function prive.inscrire();
  end if;
end $$;

/* ---------- fichiers audio : dossier privé, un sous-dossier par membre ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('sons', 'sons', false, 2000000, array['audio/mpeg'])
  on conflict (id) do update set public = false, file_size_limit = 2000000, allowed_mime_types = array['audio/mpeg'];
drop policy if exists radlabo_ecouter on storage.objects;
drop policy if exists radlabo_envoyer on storage.objects;
drop policy if exists radlabo_effacer on storage.objects;
create policy radlabo_ecouter on storage.objects for select to authenticated using (bucket_id = 'sons' and prive.est_membre());
create policy radlabo_envoyer on storage.objects for insert to authenticated
  with check (bucket_id = 'sons' and (storage.foldername(name))[1] = (select auth.uid())::text and prive.peut_envoyer());
create policy radlabo_effacer on storage.objects for delete to authenticated
  using (bucket_id = 'sons' and ((storage.foldername(name))[1] = (select auth.uid())::text or prive.est_admin()));

/* ---------- fonctions appelées par l'application ---------- */
create or replace function public.verifier_invitation(p_code text, p_pseudo text) returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from prive.invitations where code = prive.net(p_code) and utilisee is null and expire > now()) then 'code'
    when exists (select 1 from prive.membres where lower(pseudo) = lower(p_pseudo)) then 'pseudo'
    else 'ok' end;
$$;

create or replace function public.rejoindre(p_code text, p_pseudo text, p_couleur int default 0) returns void language plpgsql security definer set search_path = '' as $$
declare i prive.invitations; m uuid := auth.uid();
begin
  if m is null then raise exception 'Connecte-toi pour continuer.'; end if;
  if exists (select 1 from prive.membres where id = m) then return; end if;
  if p_pseudo !~ '^[A-Za-z0-9][A-Za-z0-9_-]{1,18}[A-Za-z0-9]$' then raise exception 'Pseudo : 3 à 20 lettres ou chiffres, sans accent ni espace.'; end if;
  select * into i from prive.invitations where code = prive.net(p_code) and utilisee is null and expire > now() for update;
  if i.code is null then raise exception 'Ce code n''est pas valable, ou il a déjà servi.'; end if;
  begin
    insert into prive.membres (id, pseudo, couleur, admin) values (m, p_pseudo, p_couleur, i.admin);
  exception when unique_violation then raise exception 'Ce pseudo est déjà pris.';
  end;
  update prive.invitations set utilisee = now(), membre = m where code = i.code;
end $$;

create or replace function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'pseudo', pseudo, 'couleur', couleur, 'admin', admin, 'suspendu', suspendu,
    'google', exists (select 1 from auth.identities where user_id = auth.uid() and provider = 'google'),
    'signalements', case when admin and not suspendu then (select count(*) from prive.signalements where not traite) else 0 end)
  from prive.membres where id = auth.uid();
$$;

create or replace function public.changer_couleur(p_couleur int) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin update prive.membres set couleur = p_couleur where id = m; end $$;

create or replace function public.fil(p_genre text, p_avant timestamptz default null, p_auteur uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.cree desc), '[]'::jsonb) from (
    select p.id, p.genre, p.texte, p.etiquette, p.fichier, p.duree, p.onde, p.cree, p.auteur, a.pseudo, a.couleur,
      (select count(*) from prive.likes l where l.publication = p.id) as likes,
      exists (select 1 from prive.likes l where l.publication = p.id and l.membre = m) as aime,
      (select count(*) from prive.commentaires c join prive.membres ca on ca.id = c.auteur where c.publication = p.id and not ca.suspendu) as commentaires
    from prive.publications p join prive.membres a on a.id = p.auteur
    where p.genre = p_genre and not a.suspendu and (p_avant is null or p.cree < p_avant) and (p_auteur is null or p.auteur = p_auteur)
    order by p.cree desc limit 15) x);
end $$;

create or replace function public.publier(p_genre text, p_texte text, p_etiquette text default '', p_fichier text default null, p_duree real default null, p_onde text default '') returns uuid language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi(); r uuid;
begin
  if (select count(*) from prive.publications where auteur = m and cree > now() - interval '1 day') >= 20 then raise exception 'Tu as déjà beaucoup publié aujourd''hui. Reviens demain.'; end if;
  if p_fichier is not null and (split_part(p_fichier, '/', 1) <> m::text or not exists (select 1 from storage.objects where bucket_id = 'sons' and name = p_fichier)) then raise exception 'Le son n''est pas arrivé. Réessaie.'; end if;
  insert into prive.publications (auteur, genre, texte, etiquette, fichier, duree, onde)
    values (m, p_genre, btrim(p_texte), p_etiquette, p_fichier, p_duree, p_onde) returning id into r;
  return r;
end $$;

create or replace function public.supprimer_publication(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  delete from prive.publications where id = p_id and (auteur = m or prive.est_admin());
  if not found then raise exception 'Cette publication n''existe plus.'; end if;
end $$;

create or replace function public.aimer(p_id uuid, p_oui boolean) returns int language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  if p_oui then
    if not exists (select 1 from prive.publications where id = p_id) then raise exception 'Cette publication n''existe plus.'; end if;
    insert into prive.likes (publication, membre) values (p_id, m) on conflict do nothing;
  else delete from prive.likes where publication = p_id and membre = m; end if;
  return (select count(*) from prive.likes where publication = p_id);
end $$;

create or replace function public.commentaires(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.moi();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.cree), '[]'::jsonb) from (
    select c.id, c.texte, c.cree, c.auteur, a.pseudo, a.couleur from prive.commentaires c join prive.membres a on a.id = c.auteur
    where c.publication = p_id and not a.suspendu order by c.cree desc limit 200) x);
end $$;

create or replace function public.commenter(p_id uuid, p_texte text) returns uuid language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi(); r uuid;
begin
  if (select count(*) from prive.commentaires where auteur = m and cree > now() - interval '1 hour') >= 60 then raise exception 'Doucement ! Attends un peu avant de commenter à nouveau.'; end if;
  if not exists (select 1 from prive.publications where id = p_id) then raise exception 'Cette publication n''existe plus.'; end if;
  insert into prive.commentaires (publication, auteur, texte) values (p_id, m, btrim(p_texte)) returning id into r;
  return r;
end $$;

create or replace function public.supprimer_commentaire(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  delete from prive.commentaires where id = p_id and (auteur = m or prive.est_admin());
  if not found then raise exception 'Ce commentaire n''existe plus.'; end if;
end $$;

create or replace function public.signaler(p_publication uuid, p_commentaire uuid, p_raison text) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  insert into prive.signalements (publication, commentaire, auteur, raison) values (p_publication, p_commentaire, m, btrim(p_raison)) on conflict do nothing;
end $$;

create or replace function public.profil(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.moi();
  return (select jsonb_build_object('id', a.id, 'pseudo', a.pseudo, 'couleur', a.couleur, 'cree', a.cree,
      'sons', (select count(*) from prive.publications where auteur = a.id and genre = 'son'),
      'likes', (select count(*) from prive.likes l join prive.publications p on p.id = l.publication where p.auteur = a.id))
    from prive.membres a where a.id = p_id and not a.suspendu);
end $$;

-- Avant de supprimer son compte, l'application efface ses fichiers : voici leur liste.
create or replace function public.mes_fichiers() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(name), '[]'::jsonb) from storage.objects where bucket_id = 'sons' and name like auth.uid()::text || '/%';
$$;
create or replace function public.supprimer_mon_compte() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connecte-toi pour continuer.'; end if;
  if prive.est_admin() and (select count(*) from prive.membres where admin) = 1 and (select count(*) from prive.membres) > 1 then
    raise exception 'Tu es le seul administrateur : supprime d''abord les autres comptes.'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- Mot de passe oublié : l'administrateur donne un code de secours, valable un jour et une seule fois.
create or replace function public.nouveau_mot_de_passe(p_pseudo text, p_code text, p_mdp text) returns boolean language plpgsql security definer set search_path = '' as $$
declare m uuid;
begin
  if char_length(p_mdp) < 8 or octet_length(p_mdp) > 72 then return false; end if;
  delete from prive.secours s using prive.membres a
    where a.id = s.membre and lower(a.pseudo) = lower(p_pseudo) and s.code = prive.net(p_code) and s.expire > now() returning a.id into m;
  if m is null then return false; end if;
  update auth.users set encrypted_password = extensions.crypt(p_mdp, extensions.gen_salt('bf', 10)) where id = m;
  begin delete from auth.sessions where user_id = m; exception when others then null; end; -- déconnecte les autres appareils
  return true;
end $$;

/* ---------- administrateur ---------- */
create or replace function public.inviter() returns text language plpgsql security definer set search_path = '' as $$
declare c text := prive.hasard();
begin
  perform prive.admin();
  if (select count(*) from prive.invitations where utilisee is null and expire > now()) >= 50 then raise exception '50 invitations attendent déjà. Partage-les d''abord.'; end if;
  insert into prive.invitations (code) values (c);
  return c;
end $$;

create or replace function public.liste_membres() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'pseudo', pseudo, 'couleur', couleur, 'admin', admin, 'suspendu', suspendu, 'cree', cree) order by cree), '[]'::jsonb) from prive.membres);
end $$;

create or replace function public.suspendre(p_id uuid, p_oui boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prive.admin();
  update prive.membres set suspendu = p_oui where id = p_id and not admin;
  if not found then raise exception 'Impossible pour ce membre.'; end if;
end $$;

create or replace function public.code_de_secours(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c text := prive.hasard();
begin
  perform prive.admin();
  if exists (select 1 from auth.users where id = p_id and raw_app_meta_data ->> 'provider' = 'google') then raise exception 'Ce membre se connecte avec Google : il n''a pas de mot de passe ici.'; end if;
  insert into prive.secours (membre, code) values (p_id, c) on conflict (membre) do update set code = c, expire = now() + interval '1 day';
  return c;
end $$;

create or replace function public.liste_signalements() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.admin();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.cree), '[]'::jsonb) from (
    select s.id, s.raison, s.cree, q.pseudo as par, s.publication, s.commentaire, coalesce(p.texte, c.texte) as texte, p.fichier, a.id as auteur, a.pseudo
    from prive.signalements s join prive.membres q on q.id = s.auteur
      left join prive.publications p on p.id = s.publication left join prive.commentaires c on c.id = s.commentaire
      join prive.membres a on a.id = coalesce(p.auteur, c.auteur)
    where not s.traite order by s.cree limit 100) x);
end $$;
create or replace function public.classer_signalement(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform prive.admin(); update prive.signalements set traite = true where id = p_id; end $$;

/* ---------- nouveautés : likes et commentaires reçus ---------- */
create or replace function prive.recus(m uuid) returns table (genre text, publication uuid, auteur uuid, pseudo text, couleur int, texte text, dit text, cree timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'like', p.id, a.id, a.pseudo, a.couleur, p.texte, null, l.cree
    from prive.publications p join prive.likes l on l.publication = p.id join prive.membres a on a.id = l.membre
    where p.auteur = m and a.id <> m and not a.suspendu
  union all
  select 'commentaire', p.id, a.id, a.pseudo, a.couleur, p.texte, c.texte, c.cree
    from prive.publications p join prive.commentaires c on c.publication = p.id join prive.membres a on a.id = c.auteur
    where p.auteur = m and a.id <> m and not a.suspendu;
$$;
create or replace function public.nouveautes() returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from prive.membres b cross join lateral prive.recus(b.id) r where b.id = auth.uid() and not b.suspendu and r.cree > b.vu;
$$;
-- Renvoie les 40 derniers, puis marque tout comme vu.
create or replace function public.activite() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare m uuid := prive.moi(); avant timestamptz; r jsonb;
begin
  select vu into avant from prive.membres where id = m for update;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.cree desc), '[]'::jsonb) into r from (select e.*, e.cree > avant as nouveau from prive.recus(m) e order by e.cree desc limit 40) x;
  update prive.membres set vu = clock_timestamp() where id = m;
  return r;
end $$;

/* ---------- droits ---------- */
revoke all on all tables in schema prive from public, anon, authenticated;
revoke all on all functions in schema prive from public, anon, authenticated;
grant usage on schema prive to authenticated;
grant execute on function prive.est_membre(), prive.est_admin(), prive.peut_envoyer() to authenticated; -- règles des fichiers
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as nom, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'nouveautes', 'activite', 'verifier_invitation', 'rejoindre', 'moi', 'changer_couleur', 'fil', 'publier', 'supprimer_publication', 'aimer', 'commentaires', 'commenter', 'supprimer_commentaire',
    'signaler', 'profil', 'mes_fichiers', 'supprimer_mon_compte', 'nouveau_mot_de_passe', 'inviter', 'liste_membres', 'suspendre', 'code_de_secours', 'liste_signalements', 'classer_signalement')
  loop
    execute format('revoke all on function %s from public, anon', f.nom);
    execute format('grant execute on function %s to authenticated', f.nom);
    if f.proname in ('verifier_invitation', 'nouveau_mot_de_passe') then execute format('grant execute on function %s to anon', f.nom); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

/* ---------- premier code ---------- */
insert into prive.invitations (code, admin)
  select prive.hasard(), true
  where not exists (select 1 from prive.membres where admin) and not exists (select 1 from prive.invitations where admin and utilisee is null and expire > now());
select coalesce(
  (select code from prive.invitations where admin and utilisee is null and expire > now() limit 1),
  'Installation à jour : l''administrateur existe déjà.') as "Ton code administrateur, à garder pour toi";
