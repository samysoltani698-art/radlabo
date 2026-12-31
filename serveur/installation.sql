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
    and (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id in ('sons', 'duos')) < 900000000;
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

/* ---------- duo : un projet fait à plusieurs, 5 personnes maximum ---------- */
-- Un membre crée le duo. Les autres entrent avec le lien, sans compte : chaque appareil a son jeton secret, gardé ici sous forme d'empreinte.
create table if not exists prive.duos (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  dossier text not null unique,
  createur uuid not null references prive.membres (id) on delete cascade,
  nom text not null default '' check (char_length(nom) <= 60),
  version bigint not null default 0,
  cree timestamptz not null default now(),
  actif timestamptz not null default now()
);
create index if not exists duos_createur on prive.duos (createur);
create table if not exists prive.duo_places (
  duo uuid not null references prive.duos (id) on delete cascade,
  place int not null,
  jeton text not null,
  nom text not null check (char_length(nom) between 1 and 24),
  couleur int not null default 0 check (couleur between 0 and 5),
  hote boolean not null default false,
  dehors text not null default '' check (dehors in ('', 'parti', 'exclu')),
  fait text not null default '' check (fait in ('', 'enregistre')),
  vu timestamptz not null default now(),
  primary key (duo, place),
  unique (duo, jeton)
);
-- Une ligne par piste, et une par réglage commun (@tempo, @texte…) : deux personnes peuvent travailler en même temps sans s'effacer.
create table if not exists prive.duo_lignes (
  duo uuid not null references prive.duos (id) on delete cascade,
  id text not null check (id ~ '^@?[A-Za-z0-9_-]{1,60}$'),
  contenu text check (octet_length(contenu) <= 400000),
  ordre real not null default 0,
  auteur int not null,
  par int not null,
  version bigint not null,
  primary key (duo, id)
);
-- Une piste appartient à la personne qui l'a créée. Pour changer celle d'un autre, il faut son accord : statut vide, puis oui ou non.
create table if not exists prive.duo_demandes (
  duo uuid not null references prive.duos (id) on delete cascade,
  piste text not null,
  de int not null,
  statut text not null default '' check (statut in ('', 'oui', 'non')),
  cree timestamptz not null default now(),
  primary key (duo, piste, de)
);
create table if not exists prive.duo_messages (
  id bigint generated always as identity primary key,
  duo uuid not null references prive.duos (id) on delete cascade,
  place int not null,
  texte text not null check (char_length(texte) between 1 and 500),
  cree timestamptz not null default clock_timestamp()
);
create index if not exists duo_messages_duo on prive.duo_messages (duo, id);
alter table prive.duo_demandes enable row level security;
alter table prive.duo_messages enable row level security;
alter table prive.duos enable row level security;
alter table prive.duo_places enable row level security;
alter table prive.duo_lignes enable row level security;

create or replace function prive.empreinte(jeton text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(jeton, ''), 'sha256'), 'hex');
$$;
-- La place de l'appareil qui appelle, ou « DUO_FIN » si le duo est arrêté ou s'il n'en fait plus partie.
create or replace function prive.duo_place(p_code text, p_jeton text) returns prive.duo_places language plpgsql stable security definer set search_path = '' as $$
declare r prive.duo_places;
begin
  select l.* into r from prive.duos d join prive.membres m on m.id = d.createur join prive.duo_places l on l.duo = d.id
    where d.code = prive.net(p_code) and l.jeton = prive.empreinte(p_jeton) and l.dehors = '' and not m.suspendu;
  if r.duo is null then raise exception 'DUO_FIN'; end if;
  return r;
end $$;
-- Mes pistes, celles dont on m'a donné l'accord, et celles d'une personne partie.
create or replace function prive.duo_permis(p_duo uuid, p_place int, p_piste text, p_auteur int) returns boolean language sql stable security definer set search_path = '' as $$
  select p_auteur = p_place or left(p_piste, 1) = '@'
    or exists (select 1 from prive.duo_demandes where duo = p_duo and piste = p_piste and de = p_place and statut = 'oui')
    or exists (select 1 from prive.duo_places where duo = p_duo and place = p_auteur and dehors <> '');
$$;
-- Dépôt d'un son : dans le dossier d'un duo existant. 120 Mo par duo, 900 Mo en tout avec la communauté.
create or replace function prive.duo_peut_envoyer(p_nom text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_nom ~ '^[A-Z0-9]{30}/[A-Za-z0-9_-]{1,60}$'
    and exists (select 1 from prive.duos d join prive.membres m on m.id = d.createur where d.dossier = split_part(p_nom, '/', 1) and not m.suspendu)
    and (select count(*) < 300 and coalesce(sum((metadata ->> 'size')::bigint), 0) < 120000000 from storage.objects where bucket_id = 'duos' and name like split_part(p_nom, '/', 1) || '/%')
    and (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id in ('sons', 'duos')) < 900000000;
$$;
create or replace function prive.duo_a_moi(p_nom text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from prive.duos where dossier = split_part(p_nom, '/', 1) and createur = auth.uid());
$$;

-- Les sons se lisent par leur adresse, impossible à deviner. Personne ne peut en demander la liste, sauf le créateur pour les siens.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('duos', 'duos', true, 30000000, array['application/octet-stream'])
  on conflict (id) do update set public = true, file_size_limit = 30000000, allowed_mime_types = array['application/octet-stream'];
drop policy if exists radlabo_duo_envoyer on storage.objects;
drop policy if exists radlabo_duo_voir on storage.objects;
drop policy if exists radlabo_duo_effacer on storage.objects;
create policy radlabo_duo_envoyer on storage.objects for insert to anon, authenticated with check (bucket_id = 'duos' and prive.duo_peut_envoyer(name));
create policy radlabo_duo_voir on storage.objects for select to authenticated using (bucket_id = 'duos' and (prive.duo_a_moi(name) or prive.est_admin()));
create policy radlabo_duo_effacer on storage.objects for delete to authenticated using (bucket_id = 'duos' and (prive.duo_a_moi(name) or prive.est_admin()));

create or replace function public.duo_creer(p_nom text, p_pseudo text, p_couleur int, p_jeton text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi(); d prive.duos;
begin
  if char_length(coalesce(p_jeton, '')) < 20 then raise exception 'Jeton refusé.'; end if;
  perform 1 from prive.membres where id = m for update;
  if (select count(*) from prive.duos where createur = m) >= 10 then raise exception 'Tu as déjà 10 duos. Arrête d''abord un ancien.'; end if;
  insert into prive.duos (code, dossier, createur, nom) values (prive.hasard(), prive.hasard() || prive.hasard() || prive.hasard(), m, left(btrim(p_nom), 60)) returning * into d;
  insert into prive.duo_places (duo, place, jeton, nom, couleur, hote) values (d.id, 1, prive.empreinte(p_jeton), left(btrim(p_pseudo), 24), p_couleur, true);
  return jsonb_build_object('code', d.code, 'dossier', d.dossier, 'place', 1);
end $$;
-- Ce que voit une personne qui reçoit le lien, avant d'entrer.
create or replace function public.duo_voir(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nom', d.nom, 'gens', (select jsonb_agg(l.nom order by l.place) from prive.duo_places l where l.duo = d.id and l.dehors = ''))
  from prive.duos d join prive.membres m on m.id = d.createur where d.code = prive.net(p_code) and not m.suspendu;
$$;
create or replace function public.duo_rejoindre(p_code text, p_pseudo text, p_couleur int, p_jeton text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d prive.duos; l prive.duo_places;
begin
  if char_length(coalesce(p_jeton, '')) < 20 then raise exception 'Jeton refusé.'; end if;
  select x.* into d from prive.duos x join prive.membres m on m.id = x.createur where x.code = prive.net(p_code) and not m.suspendu for update of x;
  if d.id is null then raise exception 'Ce duo n''existe plus, ou le lien est incomplet.'; end if;
  select * into l from prive.duo_places where duo = d.id and jeton = prive.empreinte(p_jeton);
  if l.dehors = 'exclu' then raise exception 'Tu as été retiré de ce duo.'; end if;
  if l.duo is null or l.dehors <> '' then
    if (select count(*) from prive.duo_places where duo = d.id and dehors = '') >= 5 then raise exception 'Ce duo est complet : 5 personnes maximum.'; end if;
    if (select count(*) from prive.duo_places where duo = d.id) >= 40 then raise exception 'Trop de personnes sont passées par ce duo. Demande un nouveau lien.'; end if;
  end if;
  if l.duo is null then
    insert into prive.duo_places (duo, place, jeton, nom, couleur)
      values (d.id, (select max(place) + 1 from prive.duo_places where duo = d.id), prive.empreinte(p_jeton), left(btrim(p_pseudo), 24), p_couleur) returning * into l;
  else update prive.duo_places set dehors = '', nom = left(btrim(p_pseudo), 24), couleur = p_couleur, vu = now() where duo = d.id and place = l.place; end if;
  return jsonb_build_object('code', d.code, 'dossier', d.dossier, 'place', l.place, 'nom', d.nom);
end $$;
-- Appelée toutes les quelques secondes : renvoie ce qui a changé depuis p_depuis, et qui est là.
create or replace function public.duo_suivre(p_code text, p_jeton text, p_depuis bigint, p_fait text default '', p_messages bigint default 0) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton); v bigint;
begin
  if l.fait <> p_fait or l.vu < now() - interval '8 seconds' then update prive.duo_places set vu = now(), fait = p_fait where duo = l.duo and place = l.place; end if;
  select version into v from prive.duos where id = l.duo;
  return jsonb_build_object('version', v,
    'demandes', (select coalesce(jsonb_agg(jsonb_build_object('piste', q.piste, 'de', q.de, 'statut', q.statut)), '[]'::jsonb) from prive.duo_demandes q join prive.duo_places a on a.duo = q.duo and a.place = q.de and a.dehors = '' where q.duo = l.duo),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'place', x.place, 'texte', x.texte, 'cree', x.cree) order by x.id), '[]'::jsonb) from (select * from prive.duo_messages where duo = l.duo and id > p_messages order by id desc limit 100) x),
    'gens', (select jsonb_agg(jsonb_build_object('place', place, 'nom', nom, 'couleur', couleur, 'hote', hote, 'dehors', dehors <> '', 'fait', fait, 'absent', extract(epoch from now() - vu)::int) order by place) from prive.duo_places where duo = l.duo),
    'lignes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'contenu', contenu, 'ordre', ordre, 'auteur', auteur, 'par', par) order by version), '[]'::jsonb) from prive.duo_lignes where duo = l.duo and version > p_depuis and version <= v));
end $$;
-- p_lignes : [{ id, contenu (texte, ou null pour effacer), ordre }]. p_depuis : ce que l'appareil a déjà lu.
-- Si une de ces lignes a changé entre-temps, rien n'est écrit et la réponse est -1 : l'appareil relit, réunit les changements, puis recommence.
create or replace function public.duo_ecrire(p_code text, p_jeton text, p_lignes jsonb, p_depuis bigint) returns bigint language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton); v bigint; x jsonb; a int;
begin
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) > 60 then raise exception 'Trop de changements à la fois.'; end if;
  perform 1 from prive.duos where id = l.duo for update; -- une écriture à la fois
  if exists (select 1 from prive.duo_lignes q join jsonb_array_elements(p_lignes) e on e ->> 'id' = q.id where q.duo = l.duo and q.version > p_depuis) then return -1; end if;
  update prive.duos set version = version + 1, actif = now() where id = l.duo returning version into v;
  for x in select * from jsonb_array_elements(p_lignes) loop
    if octet_length(x ->> 'contenu') > 400000 then raise exception 'Cette piste est trop lourde pour un duo.'; end if;
    select auteur into a from prive.duo_lignes where duo = l.duo and id = x ->> 'id';
    if not prive.duo_permis(l.duo, l.place, x ->> 'id', coalesce(a, l.place)) then raise exception 'Cette piste est à quelqu''un d''autre : demande-lui d''abord.'; end if;
    insert into prive.duo_lignes (duo, id, contenu, ordre, auteur, par, version)
      values (l.duo, x ->> 'id', x ->> 'contenu', coalesce((x ->> 'ordre')::real, 0), l.place, l.place, v)
      on conflict (duo, id) do update set contenu = excluded.contenu, ordre = excluded.ordre, par = excluded.par, version = excluded.version;
    if x ->> 'id' = '@nom' then update prive.duos set nom = left(coalesce((x ->> 'contenu')::jsonb #>> '{}', ''), 60) where id = l.duo; end if;
  end loop;
  if (select count(*) from prive.duo_lignes where duo = l.duo and contenu is not null) > 40 or (select count(*) from prive.duo_lignes where duo = l.duo) > 2000 then raise exception 'Trop de pistes dans ce duo.'; end if;
  return v;
end $$;
create or replace function public.duo_demander(p_code text, p_jeton text, p_piste text) returns void language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton);
begin
  if not exists (select 1 from prive.duo_lignes where duo = l.duo and id = p_piste and contenu is not null and left(id, 1) <> '@' and auteur <> l.place) then raise exception 'Cette piste n''existe plus.'; end if;
  insert into prive.duo_demandes (duo, piste, de) values (l.duo, p_piste, l.place)
    on conflict (duo, piste, de) do update set statut = '', cree = now() where prive.duo_demandes.statut = 'non';
end $$;
-- Seule la personne qui a créé la piste répond. Elle peut aussi changer d'avis plus tard.
create or replace function public.duo_repondre(p_code text, p_jeton text, p_piste text, p_de int, p_oui boolean) returns void language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton);
begin
  if not exists (select 1 from prive.duo_lignes where duo = l.duo and id = p_piste and auteur = l.place) then raise exception 'Cette piste n''est pas à toi.'; end if;
  update prive.duo_demandes set statut = case when p_oui then 'oui' else 'non' end where duo = l.duo and piste = p_piste and de = p_de;
end $$;
create or replace function public.duo_dire(p_code text, p_jeton text, p_texte text) returns void language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton);
begin
  if (select count(*) from prive.duo_messages where duo = l.duo and place = l.place and cree > now() - interval '1 minute') >= 20 then raise exception 'Doucement ! Attends un peu avant d''écrire à nouveau.'; end if;
  insert into prive.duo_messages (duo, place, texte) values (l.duo, l.place, btrim(p_texte));
  delete from prive.duo_messages where duo = l.duo and id <= (select id from prive.duo_messages where duo = l.duo order by id desc offset 300 limit 1);
end $$;
create or replace function public.duo_quitter(p_code text, p_jeton text) returns void language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton);
begin update prive.duo_places set dehors = 'parti', fait = '' where duo = l.duo and place = l.place and not hote; end $$;
create or replace function public.duo_exclure(p_code text, p_jeton text, p_place int) returns void language plpgsql security definer set search_path = '' as $$
declare l prive.duo_places := prive.duo_place(p_code, p_jeton);
begin
  if not l.hote then raise exception 'Seule la personne qui a créé le duo peut faire ça.'; end if;
  update prive.duo_places set dehors = 'exclu', fait = '' where duo = l.duo and place = p_place and not hote;
end $$;
-- Mes duos, avec leurs fichiers : l'application les efface avant d'arrêter le duo. « inutiles » : sons qui ne servent plus depuis un jour.
create or replace function public.mes_duos() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'nom', d.nom, 'actif', d.actif,
      'gens', (select count(*) from prive.duo_places where duo = d.id and dehors = ''),
      'fichiers', (select coalesce(jsonb_agg(o.name), '[]'::jsonb) from storage.objects o where o.bucket_id = 'duos' and o.name like d.dossier || '/%'),
      'inutiles', (select coalesce(jsonb_agg(o.name), '[]'::jsonb) from storage.objects o where o.bucket_id = 'duos' and o.name like d.dossier || '/%' and o.created_at < now() - interval '1 day'
        and not exists (select 1 from prive.duo_lignes l where l.duo = d.id and position(split_part(o.name, '/', 2) in l.contenu) > 0))) order by d.actif desc), '[]'::jsonb)
    from prive.duos d where d.createur = m);
end $$;
create or replace function public.duo_fermer(p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := prive.moi();
begin delete from prive.duos where code = prive.net(p_code) and createur = m; end $$;

/* ---------- droits ---------- */
revoke all on all tables in schema prive from public, anon, authenticated;
revoke all on all functions in schema prive from public, anon, authenticated;
grant usage on schema prive to anon, authenticated;
grant execute on function prive.est_membre(), prive.est_admin(), prive.peut_envoyer() to authenticated; -- règles des fichiers
grant execute on function prive.duo_a_moi(text) to authenticated;
grant execute on function prive.duo_peut_envoyer(text) to anon, authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as nom, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'nouveautes', 'activite', 'verifier_invitation', 'rejoindre', 'moi', 'changer_couleur', 'fil', 'publier', 'supprimer_publication', 'aimer', 'commentaires', 'commenter', 'supprimer_commentaire',
    'signaler', 'profil', 'mes_fichiers', 'supprimer_mon_compte', 'nouveau_mot_de_passe', 'inviter', 'liste_membres', 'suspendre', 'code_de_secours', 'liste_signalements', 'classer_signalement',
    'duo_creer', 'duo_voir', 'duo_rejoindre', 'duo_suivre', 'duo_ecrire', 'duo_demander', 'duo_repondre', 'duo_dire', 'duo_quitter', 'duo_exclure', 'mes_duos', 'duo_fermer')
  loop
    execute format('revoke all on function %s from public, anon', f.nom);
    execute format('grant execute on function %s to authenticated', f.nom);
    if f.proname in ('verifier_invitation', 'nouveau_mot_de_passe', 'duo_voir', 'duo_rejoindre', 'duo_suivre', 'duo_ecrire', 'duo_demander', 'duo_repondre', 'duo_dire', 'duo_quitter', 'duo_exclure') then execute format('grant execute on function %s to anon', f.nom); end if;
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
