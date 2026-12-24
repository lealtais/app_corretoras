-- =============================================================================
-- Corretoras de Sucesso Imóveis — esquema do banco (Supabase)
--
-- Como usar: cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Pode ser rodado mais de uma vez sem perder dados. Depois, para ter imóveis de
-- exemplo, rode também o supabase_seed.sql.
--
-- Modelo de segurança:
--   * public.properties guarda só o que o cliente pode ver. Qualquer pessoa pode
--     LER essa tabela; ninguém pode alterá-la diretamente pela API.
--   * O schema "private" (observações, contato do proprietário, administradores,
--     senhas e sessões) não é exposto pela API do Supabase.
--   * Senhas são guardadas apenas como hash bcrypt.
--   * Tudo que é de administrador passa por funções (RPC) que exigem um token de
--     sessão válido, obtido com admin_login.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------

create table if not exists public.properties (
  id text primary key,
  code text not null,
  name text not null,
  type text not null check (type in ('Apartamento', 'Casa', 'Cobertura', 'Terreno', 'Outros')),
  location text not null,
  agency_address text not null default 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
  beach_distance integer not null default 0,
  area numeric not null default 0,
  price numeric not null default 0,
  condominium numeric default 0,
  iptu numeric default 0,
  bedrooms integer not null default 0,
  bathrooms integer not null default 0,
  parking_spaces integer default 0,
  status text not null default 'Disponível' check (status in ('Disponível', 'Vendido', 'Reservado')),
  image_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists private.property_private (
  property_id text primary key references public.properties(id) on delete cascade,
  notes text[] not null default '{}',
  owner_contact text
);

create table if not exists private.admins (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists private.admin_sessions (
  token_hash text primary key,
  admin_id uuid not null references private.admins(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

create table if not exists private.login_attempts (
  id bigint generated always as identity primary key,
  username text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists login_attempts_username_time
  on private.login_attempts (username, attempted_at);

-- -----------------------------------------------------------------------------
-- Migração do esquema antigo (dados sensíveis estavam em colunas públicas e
-- senhas em texto puro). As senhas antigas NÃO são migradas: elas ficaram
-- expostas e devem ser consideradas comprometidas.
-- -----------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'properties' and column_name = 'notes'
  ) then
    execute $m$
      insert into private.property_private (property_id, notes, owner_contact)
      select id, coalesce(notes, '{}'), nullif(owner_contact, '')
      from public.properties
      on conflict (property_id) do nothing
    $m$;
  end if;
end $$;

alter table public.properties
  drop column if exists notes,
  drop column if exists owner_contact,
  drop column if exists is_favorite;

drop table if exists public.app_users;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------

alter table public.properties enable row level security;
alter table private.property_private enable row level security;
alter table private.admins enable row level security;
alter table private.admin_sessions enable row level security;
alter table private.login_attempts enable row level security;

drop policy if exists "Permitir leitura e escrita em properties" on public.properties;
drop policy if exists "Leitura pública de imóveis" on public.properties;
create policy "Leitura pública de imóveis"
  on public.properties for select
  to anon, authenticated
  using (true);

-- Leitura liberada; nenhuma escrita direta pela API (só pelas funções abaixo).
grant usage on schema public to anon, authenticated;
grant select on public.properties to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.properties from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Funções internas (schema private, não acessíveis pela API)
-- -----------------------------------------------------------------------------

create or replace function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

create or replace function private.require_admin(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid;
begin
  select s.admin_id into v_admin
  from private.admin_sessions s
  where s.token_hash = private.hash_token(p_token)
    and s.expires_at > now();

  if v_admin is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '28000';
  end if;
  return v_admin;
end;
$$;

create or replace function private.normalize_username(p_username text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := lower(btrim(coalesce(p_username, '')));
begin
  if length(v) < 3 or length(v) > 60 or v !~ '^[a-z0-9._@-]+$' then
    raise exception 'Usuário inválido: use de 3 a 60 caracteres (letras, números, ponto, hífen, _ ou @).';
  end if;
  return v;
end;
$$;

create or replace function private.hash_password(p_password text)
returns text
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_password is null or length(p_password) < 8 then
    raise exception 'A senha precisa ter pelo menos 8 caracteres.';
  end if;
  return extensions.crypt(p_password, extensions.gen_salt('bf', 10));
end;
$$;

-- -----------------------------------------------------------------------------
-- Funções públicas (RPC) — todas exigem token, exceto admin_login
-- -----------------------------------------------------------------------------

-- Retorna {token, admin:{id, username}} ou {error}. Bloqueia por 15 minutos
-- após 5 tentativas erradas para o mesmo usuário.
create or replace function public.admin_login(p_username text, p_password text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := lower(btrim(coalesce(p_username, '')));
  v_admin private.admins%rowtype;
  v_fails int;
  v_token text;
begin
  delete from private.login_attempts where attempted_at < now() - interval '1 day';
  delete from private.admin_sessions where expires_at < now();

  select count(*) into v_fails
  from private.login_attempts
  where username = v_user and attempted_at > now() - interval '15 minutes';

  if v_fails >= 5 then
    return json_build_object('error', 'Muitas tentativas. Aguarde 15 minutos e tente novamente.');
  end if;

  select * into v_admin from private.admins where username = v_user;

  if v_admin.id is null
     or v_admin.password_hash <> extensions.crypt(coalesce(p_password, ''), v_admin.password_hash) then
    insert into private.login_attempts (username) values (v_user);
    return json_build_object('error', 'Usuário ou senha incorretos.');
  end if;

  delete from private.login_attempts where username = v_user;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.admin_sessions (token_hash, admin_id)
  values (private.hash_token(v_token), v_admin.id);

  return json_build_object(
    'token', v_token,
    'admin', json_build_object('id', v_admin.id, 'username', v_admin.username)
  );
end;
$$;

create or replace function public.admin_logout(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.admin_sessions where token_hash = private.hash_token(p_token);
$$;

create or replace function public.admin_me(p_token text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.require_admin(p_token);
begin
  return (select json_build_object('id', a.id, 'username', a.username)
          from private.admins a where a.id = v_id);
end;
$$;

create or replace function public.admin_list(p_token text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce(
    (select json_agg(json_build_object('id', a.id, 'username', a.username) order by a.username)
     from private.admins a),
    '[]'::json
  );
end;
$$;

create or replace function public.admin_create(p_token text, p_username text, p_password text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text;
  v_new private.admins%rowtype;
begin
  perform private.require_admin(p_token);
  v_user := private.normalize_username(p_username);

  insert into private.admins (username, password_hash)
  values (v_user, private.hash_password(p_password))
  returning * into v_new;

  return json_build_object('id', v_new.id, 'username', v_new.username);
exception
  when unique_violation then
    raise exception 'Este usuário já existe.';
end;
$$;

create or replace function public.admin_delete(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_admin(p_token);
begin
  if p_id = v_me then
    raise exception 'Você não pode excluir a si mesmo.';
  end if;
  delete from private.admins where id = p_id;
end;
$$;

-- Altera o próprio usuário e, opcionalmente, a senha. Exige a senha atual.
-- Ao trocar a senha, encerra as outras sessões abertas desse administrador.
create or replace function public.admin_update_self(
  p_token text,
  p_current_password text,
  p_username text,
  p_new_password text default null
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_admin(p_token);
  v_hash text;
  v_user text;
begin
  select password_hash into v_hash from private.admins where id = v_me;
  if v_hash <> extensions.crypt(coalesce(p_current_password, ''), v_hash) then
    raise exception 'Senha atual incorreta.';
  end if;

  v_user := private.normalize_username(p_username);

  begin
    update private.admins set username = v_user where id = v_me;
  exception
    when unique_violation then
      raise exception 'Este usuário já existe.';
  end;

  if p_new_password is not null and p_new_password <> '' then
    update private.admins set password_hash = private.hash_password(p_new_password) where id = v_me;
    delete from private.admin_sessions
    where admin_id = v_me and token_hash <> private.hash_token(p_token);
  end if;

  return json_build_object('id', v_me, 'username', v_user);
end;
$$;

-- Imóveis com observações e contato do proprietário (só administradores).
create or replace function public.admin_list_properties(p_token text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce(
    (select json_agg(
              to_jsonb(p) || jsonb_build_object(
                'notes', coalesce(pp.notes, '{}'),
                'owner_contact', pp.owner_contact
              )
              order by p.created_at desc)
     from public.properties p
     left join private.property_private pp on pp.property_id = p.id),
    '[]'::json
  );
end;
$$;

create or replace function public.admin_save_property(p_token text, p_property jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(p_property->>'id'), '');
begin
  perform private.require_admin(p_token);
  if v_id is null then
    raise exception 'Imóvel sem identificador.';
  end if;

  insert into public.properties (
    id, code, name, type, location, agency_address, beach_distance, area, price,
    condominium, iptu, bedrooms, bathrooms, parking_spaces, status, image_url
  ) values (
    v_id,
    coalesce(nullif(p_property->>'code', ''), 'CSI-100'),
    p_property->>'name',
    p_property->>'type',
    p_property->>'location',
    coalesce(nullif(p_property->>'agency_address', ''), 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP'),
    round(coalesce((p_property->>'beach_distance')::numeric, 0))::int,
    coalesce((p_property->>'area')::numeric, 0),
    coalesce((p_property->>'price')::numeric, 0),
    coalesce((p_property->>'condominium')::numeric, 0),
    coalesce((p_property->>'iptu')::numeric, 0),
    coalesce((p_property->>'bedrooms')::int, 0),
    coalesce((p_property->>'bathrooms')::int, 0),
    coalesce((p_property->>'parking_spaces')::int, 0),
    coalesce(nullif(p_property->>'status', ''), 'Disponível'),
    p_property->>'image_url'
  )
  on conflict (id) do update set
    code = excluded.code,
    name = excluded.name,
    type = excluded.type,
    location = excluded.location,
    agency_address = excluded.agency_address,
    beach_distance = excluded.beach_distance,
    area = excluded.area,
    price = excluded.price,
    condominium = excluded.condominium,
    iptu = excluded.iptu,
    bedrooms = excluded.bedrooms,
    bathrooms = excluded.bathrooms,
    parking_spaces = excluded.parking_spaces,
    status = excluded.status,
    image_url = excluded.image_url;

  insert into private.property_private (property_id, notes, owner_contact)
  values (
    v_id,
    coalesce(array(select jsonb_array_elements_text(coalesce(p_property->'notes', '[]'::jsonb))), '{}'),
    nullif(p_property->>'owner_contact', '')
  )
  on conflict (property_id) do update set
    notes = excluded.notes,
    -- Só altera o contato se ele foi enviado (o formulário ainda não o edita).
    owner_contact = case
      when p_property ? 'owner_contact' then excluded.owner_contact
      else private.property_private.owner_contact
    end;
end;
$$;

create or replace function public.admin_delete_property(p_token text, p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  delete from public.properties where id = p_id;
end;
$$;

-- Funções internas: ninguém de fora executa.
revoke execute on all functions in schema private from public, anon, authenticated;

-- Funções públicas: só pela API, e cada uma valida o token.
revoke execute on function public.admin_login(text, text) from public;
revoke execute on function public.admin_logout(text) from public;
revoke execute on function public.admin_me(text) from public;
revoke execute on function public.admin_list(text) from public;
revoke execute on function public.admin_create(text, text, text) from public;
revoke execute on function public.admin_delete(text, uuid) from public;
revoke execute on function public.admin_update_self(text, text, text, text) from public;
revoke execute on function public.admin_list_properties(text) from public;
revoke execute on function public.admin_save_property(text, jsonb) from public;
revoke execute on function public.admin_delete_property(text, text) from public;

grant execute on function public.admin_login(text, text) to anon, authenticated;
grant execute on function public.admin_logout(text) to anon, authenticated;
grant execute on function public.admin_me(text) to anon, authenticated;
grant execute on function public.admin_list(text) to anon, authenticated;
grant execute on function public.admin_create(text, text, text) to anon, authenticated;
grant execute on function public.admin_delete(text, uuid) to anon, authenticated;
grant execute on function public.admin_update_self(text, text, text, text) to anon, authenticated;
grant execute on function public.admin_list_properties(text) to anon, authenticated;
grant execute on function public.admin_save_property(text, jsonb) to anon, authenticated;
grant execute on function public.admin_delete_property(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Primeiro administrador
-- Se ainda não existir nenhum, cria o usuário "admin" com uma senha aleatória e
-- mostra a senha no resultado abaixo (uma única vez). Anote-a e troque-a no app.
-- -----------------------------------------------------------------------------

with senha as (
  select translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', 'xy') as valor
),
novo as (
  insert into private.admins (username, password_hash)
  select 'admin', extensions.crypt(senha.valor, extensions.gen_salt('bf', 10))
  from senha
  where not exists (select 1 from private.admins)
  returning username
)
select novo.username as usuario, senha.valor as senha_inicial
from novo, senha;
