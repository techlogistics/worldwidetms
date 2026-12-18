-- TECH LOGISTICS63 — Email approval (ALLOW / DO NOT ALLOW links) migration.
-- Run this once in Supabase -> SQL Editor on an existing project.
-- Fresh projects get the same SQL from supabase/schema.sql.

-- ---------------------------------------------------------------- tokens
-- One-time, expiring approval tokens. Only the SHA-256 hash is stored.
-- Row level security is ON and there are NO policies: only the service role
-- (used inside the access-approval Edge Function) can read or write this table.
create table if not exists public.access_approval_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  action text check (action in ('allow', 'deny')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Only one active (unused) token per user: stops duplicate emails and duplicate requests.
create unique index if not exists access_approval_tokens_one_active_idx
  on public.access_approval_tokens (profile_id)
  where used_at is null;

create index if not exists access_approval_tokens_profile_idx
  on public.access_approval_tokens (profile_id);

alter table public.access_approval_tokens enable row level security;
revoke all on table public.access_approval_tokens from public, anon, authenticated;

-- ---------------------------------------------------------------- signup role
-- New sign-up can ask for a non-admin role. Admin roles cannot be self-requested.
-- Owner address still becomes active Super Admin. Everyone else waits as pending.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  default_company uuid;
  asked text;
begin
  select id into default_company from public.companies order by created_at limit 1;
  asked := lower(coalesce(new.raw_user_meta_data ->> 'requested_role', 'dispatcher'));

  insert into public.profiles (id, email, full_name, role, company_id, status)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    case
      when lower(coalesce(new.email, '')) = 'dispatcher@techlogistics63.com' then 'super_admin'
      when asked in ('dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user') then asked
      else 'dispatcher'
    end,
    default_company,
    case when lower(coalesce(new.email, '')) = 'dispatcher@techlogistics63.com' then 'active' else 'pending' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------- token cleanup
-- When a profile is decided (by email link OR by Admin & Users), close any open token.
create or replace function public.close_approval_tokens()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'pending' and new.status <> 'pending' then
    update public.access_approval_tokens
    set used_at = now()
    where profile_id = new.id and used_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists close_approval_tokens on public.profiles;
create trigger close_approval_tokens
after update on public.profiles
for each row execute function public.close_approval_tokens();

-- ---------------------------------------------------------------- decide by token
-- Called only by the access-approval Edge Function with the service role.
-- Validates the token hash, expiry and single use, then updates the SAME profiles row
-- that Admin & Users uses: allow -> status 'active' with the requested role, deny -> 'blocked'.
create or replace function public.decide_access_request(p_token_hash text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  p record;
begin
  if p_action is null or p_action not in ('allow', 'deny') then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  select * into t from public.access_approval_tokens where token_hash = p_token_hash for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if t.used_at is not null then
    return jsonb_build_object('ok', false, 'error', 'used');
  end if;
  if t.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  select * into p from public.profiles where id = t.profile_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if lower(coalesce(p.email, '')) = 'dispatcher@techlogistics63.com' then
    return jsonb_build_object('ok', false, 'error', 'protected');
  end if;

  if p.status <> 'pending' then
    update public.access_approval_tokens set used_at = now(), action = p_action where id = t.id;
    return jsonb_build_object('ok', false, 'error', 'already_decided', 'name', p.full_name, 'email', p.email, 'status', p.status);
  end if;

  -- Burn the token first, so the same link can never work twice.
  update public.access_approval_tokens set used_at = now(), action = p_action where id = t.id;

  if p_action = 'allow' then
    update public.profiles
    set status = 'active',
        role = case
          when p.role in ('dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user', 'company_admin', 'super_admin')
            then p.role
          else 'dispatcher'
        end
    where id = p.id;

    insert into public.activity (company_id, actor_email, action, entity, entity_id, detail)
    values (p.company_id, 'email-link', 'Approved', 'profiles', p.id::text,
            coalesce(p.full_name, '') || ' (' || p.email || ') allowed by email link as ' || p.role);

    return jsonb_build_object('ok', true, 'action', 'allow', 'name', p.full_name, 'email', p.email, 'role', p.role);
  else
    update public.profiles set status = 'blocked' where id = p.id;

    insert into public.activity (company_id, actor_email, action, entity, entity_id, detail)
    values (p.company_id, 'email-link', 'Rejected', 'profiles', p.id::text,
            coalesce(p.full_name, '') || ' (' || p.email || ') rejected by email link');

    return jsonb_build_object('ok', true, 'action', 'deny', 'name', p.full_name, 'email', p.email);
  end if;
end;
$$;

revoke all on function public.decide_access_request(text, text) from public, anon, authenticated;
grant execute on function public.decide_access_request(text, text) to service_role;
