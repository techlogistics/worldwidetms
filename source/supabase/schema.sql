-- TECH LOGISTICS63 — Supabase schema, row level security and storage.
-- Run this once in Supabase -> SQL Editor. It is safe to run again.
-- Free plan is enough for the core TMS.

-- ---------------------------------------------------------------- companies
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

insert into public.companies (name)
select 'Tech Logistics63'
where not exists (select 1 from public.companies);

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'dispatcher'
    check (role in ('super_admin','company_admin','dispatcher','fleet_manager','accounting','driver','carrier_user')),
  company_id uuid references public.companies (id),
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  carrier_ids uuid[] not null default '{}',
  phone text,
  created_at timestamptz not null default now()
);

-- New sign-up: the owner address becomes an active Super Admin, everyone else waits.
-- A new user can ask for a non-admin role; admin roles cannot be self-requested.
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Helpers used by every policy. SECURITY DEFINER stops policy recursion.
create or replace function public.my_company() returns uuid
language sql stable security definer set search_path = public as $$
  select company_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'active' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  -- Only the owner account is an admin.
  select coalesce((
    select role = 'super_admin' and lower(email) = 'dispatcher@techlogistics63.com'
    from public.profiles where id = auth.uid()
  ), false)
$$;

create or replace function public.my_carrier_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(carrier_ids, '{}') from public.profiles where id = auth.uid()
$$;

-- ---------------------------------------------------------------- business tables
create table if not exists public.carriers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  company_name text not null,
  mc_number text default '',
  usdot_number text default '',
  contact_person text default '',
  phone text default '',
  email text default '',
  address text default '',
  city text default '',
  state text default '',
  zip text default '',
  equipment_types text[] default '{}',
  trucks_count int default 0,
  authority_status text default 'Pending',
  insurance_expiry date,
  dispatcher_id uuid references public.profiles (id),
  notes text default '',
  commission_pct numeric default 6,
  onboarded boolean default false,
  created_at timestamptz default now()
);

create table if not exists public.trucks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  carrier_id uuid references public.carriers (id) on delete set null,
  truck_number text not null,
  vin text default '',
  license_plate text default '',
  equipment_type text default 'Dry Van',
  trailer_type text default '',
  current_city text default '',
  current_state text default '',
  driver_id uuid,
  status text default 'Available',
  eld_provider text default '',
  insurance_expiry date,
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  carrier_id uuid references public.carriers (id) on delete set null,
  truck_id uuid,
  full_name text not null,
  phone text default '',
  email text default '',
  cdl_number text default '',
  cdl_state text default '',
  cdl_expiry date,
  medical_card_expiry date,
  pay_type text default 'Percentage',
  pay_rate numeric default 0,
  availability text default 'Available',
  profile_id uuid references public.profiles (id),
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.brokers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  company_name text not null,
  mc_number text default '',
  contact_person text default '',
  phone text default '',
  email text default '',
  website text default '',
  payment_terms text default 'Net 30',
  days_to_pay int default 30,
  credit_info text default '',
  credit_verified boolean default false,
  rating int default 3,
  blacklisted boolean default false,
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.loads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  load_number text not null,
  status text default 'New',
  broker_id uuid references public.brokers (id) on delete set null,
  broker_name text default '',
  broker_mc text default '',
  broker_contact text default '',
  pickup_address text default '',
  pickup_city text default '',
  pickup_state text default '',
  pickup_zip text default '',
  pickup_date date,
  pickup_time text default '',
  delivery_address text default '',
  delivery_city text default '',
  delivery_state text default '',
  delivery_zip text default '',
  delivery_date date,
  delivery_time text default '',
  commodity text default '',
  weight numeric default 0,
  pieces numeric default 0,
  equipment text default 'Dry Van',
  loaded_miles numeric default 0,
  deadhead_miles numeric default 0,
  gross_rate numeric default 0,
  driver_pay numeric default 0,
  dispatch_fee_pct numeric default 6,
  other_expenses numeric default 0,
  carrier_id uuid references public.carriers (id) on delete set null,
  truck_id uuid references public.trucks (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  dispatcher_id uuid references public.profiles (id) on delete set null,
  notes text default '',
  created_at timestamptz default now()
);

create unique index if not exists loads_number_company_idx on public.loads (company_id, load_number);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  name text not null,
  doc_type text default 'Other',
  load_id uuid references public.loads (id) on delete set null,
  carrier_id uuid references public.carriers (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  file_path text,
  mime_type text default '',
  size_bytes bigint default 0,
  expires_at date,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  invoice_number text not null,
  load_id uuid references public.loads (id) on delete set null,
  carrier_id uuid references public.carriers (id) on delete set null,
  amount numeric default 0,
  status text default 'Draft',
  issue_date date default current_date,
  due_date date,
  paid_date date,
  factored boolean default false,
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  load_id uuid references public.loads (id) on delete set null,
  truck_id uuid references public.trucks (id) on delete set null,
  type text default 'Other',
  amount numeric default 0,
  expense_date date default current_date,
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  company_name text not null,
  contact_person text default '',
  phone text default '',
  email text default '',
  mc_number text default '',
  usdot_number text default '',
  status text default 'New',
  owner_id uuid references public.profiles (id) on delete set null,
  next_follow_up date,
  notes text default '',
  created_at timestamptz default now()
);

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  actor_email text default '',
  action text default '',
  entity text default '',
  entity_id text,
  detail text default '',
  created_at timestamptz default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id),
  title text default '',
  body text default '',
  kind text default 'info',
  read boolean default false,
  created_at timestamptz default now()
);

create or replace function public.my_driver_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.drivers where profile_id = auth.uid() limit 1
$$;

-- ---------------------------------------------------------------- RLS
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.carriers enable row level security;
alter table public.trucks enable row level security;
alter table public.drivers enable row level security;
alter table public.brokers enable row level security;
alter table public.loads enable row level security;
alter table public.documents enable row level security;
alter table public.invoices enable row level security;
alter table public.expenses enable row level security;
alter table public.leads enable row level security;
alter table public.activity enable row level security;
alter table public.notifications enable row level security;

-- companies: read your own company, admins can read all.
drop policy if exists companies_read on public.companies;
create policy companies_read on public.companies for select
  using (id = public.my_company() or public.my_role() = 'super_admin');

-- profiles: own row, admins of the same company, super admin all.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles p where p.id = auth.uid()));

drop policy if exists profiles_admin_write on public.profiles;
-- Only the owner can change another user's role or access. Admin roles stay with the owner.
create policy profiles_admin_write on public.profiles for update
  using (public.is_admin() and id <> auth.uid())
  with check (
    public.is_admin()
    and id <> auth.uid()
    and role in ('dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user')
  );

-- Office roles write data; drivers and carrier users are read-only.
create or replace function public.can_write(module text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case module
      when 'carriers'  then role in ('super_admin')
      when 'trucks'    then role in ('super_admin','fleet_manager','dispatcher')
      when 'drivers'   then role in ('super_admin','fleet_manager')
      when 'loads'     then role in ('super_admin','dispatcher','fleet_manager')
      when 'brokers'   then role in ('super_admin','dispatcher')
      when 'documents' then role in ('super_admin','dispatcher','fleet_manager','accounting')
      when 'invoices'  then role in ('super_admin','accounting')
      when 'expenses'  then role in ('super_admin','accounting','fleet_manager')
      when 'leads'     then role in ('super_admin','dispatcher')
      else role in ('super_admin')
    end
    from public.profiles where id = auth.uid() and status = 'active'
  ), false)
$$;

do $$
declare t text;
begin
  foreach t in array array['carriers','trucks','drivers','brokers','loads','documents','invoices','expenses','leads','notifications']
  loop
    execute format('drop policy if exists %I_read on public.%I', t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);

    -- Loads and carriers have their own scoped read policies below.
    if t not in ('loads', 'carriers') then
      execute format($f$
        create policy %I_read on public.%I for select
        using (company_id = public.my_company() and public.is_active())
      $f$, t, t);
    end if;

    execute format($f$
      create policy %I_write on public.%I for insert
      with check (company_id = public.my_company() and public.can_write(%L))
    $f$, t, t, t);

    execute format($f$
      create policy %I_update on public.%I for update
      using (company_id = public.my_company() and public.can_write(%L))
      with check (company_id = public.my_company() and public.can_write(%L))
    $f$, t, t, t, t);

    execute format($f$
      create policy %I_delete on public.%I for delete
      using (company_id = public.my_company() and public.can_write(%L))
    $f$, t, t, t);
  end loop;
end $$;

-- Loads: drivers only see their own loads; carrier users only their carrier loads.
drop policy if exists loads_driver_scope on public.loads;
drop policy if exists loads_read on public.loads;
create policy loads_read on public.loads for select
  using (
    company_id = public.my_company()
    and public.is_active()
    and (public.my_role() <> 'driver' or driver_id = public.my_driver_id())
    and (public.my_role() <> 'carrier_user' or carrier_id = any (public.my_carrier_ids()))
  );

-- Carriers: dispatchers with ticked carriers see only those carriers; carrier users only their own carrier.
drop policy if exists carriers_dispatcher_scope on public.carriers;
drop policy if exists carriers_read on public.carriers;
create policy carriers_read on public.carriers for select
  using (
    company_id = public.my_company()
    and public.is_active()
    and (
      public.my_role() not in ('dispatcher','carrier_user')
      or (public.my_role() = 'dispatcher' and (cardinality(public.my_carrier_ids()) = 0 or id = any (public.my_carrier_ids())))
      or (public.my_role() = 'carrier_user' and id = any (public.my_carrier_ids()))
    )
  );

-- activity: read your company, insert your own rows.
drop policy if exists activity_read on public.activity;
create policy activity_read on public.activity for select
  using (company_id = public.my_company() and public.is_active());

drop policy if exists activity_insert on public.activity;
create policy activity_insert on public.activity for insert
  with check (company_id = public.my_company() and auth.uid() is not null);

drop policy if exists activity_admin_delete on public.activity;
create policy activity_admin_delete on public.activity for delete
  using (public.is_admin());

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Files live under <company_id>/... so one company never reads or deletes another company's files.
drop policy if exists documents_read on storage.objects;
create policy documents_read on storage.objects for select
  using (
    bucket_id = 'documents'
    and auth.uid() is not null
    and (public.is_active() or public.is_admin())
    and (storage.foldername(name))[1] = public.my_company()::text
  );

drop policy if exists documents_insert on storage.objects;
create policy documents_insert on storage.objects for insert
  with check (
    bucket_id = 'documents'
    and public.can_write('documents')
    and (storage.foldername(name))[1] = public.my_company()::text
  );

drop policy if exists documents_delete on storage.objects;
create policy documents_delete on storage.objects for delete
  using (
    bucket_id = 'documents'
    and public.can_write('documents')
    and (storage.foldername(name))[1] = public.my_company()::text
  );

-- Non-owner users may edit only their own name and phone. They cannot approve themselves,
-- change their role, move company or add carrier access. Only the owner can change other users.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_owner boolean;
begin
  if auth.uid() is null then
    return new;
  end if;
  actor_owner := lower(coalesce((select email from public.profiles where id = auth.uid()), '')) = 'dispatcher@techlogistics63.com';
  if old.id = auth.uid() and not actor_owner then
    new.id := old.id;
    new.email := old.email;
    new.role := old.role;
    new.status := old.status;
    new.company_id := old.company_id;
    new.carrier_ids := old.carrier_ids;
  elsif old.id <> auth.uid() then
    if not actor_owner then
      raise exception 'Only the owner can change user access.';
    end if;
    if new.role in ('super_admin', 'company_admin') then
      raise exception 'Admin roles are reserved for the owner account.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
before update on public.profiles
for each row execute function public.guard_profile_update();

-- Owner account is protected: nobody can block, demote, change the email or delete it.
create or replace function public.protect_owner_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(old.email, '')) = 'dispatcher@techlogistics63.com' then
    if tg_op = 'DELETE' then
      raise exception 'The owner account is protected and cannot be deleted.';
    end if;
    new.role := 'super_admin';
    new.status := 'active';
    new.email := old.email;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_owner_profile on public.profiles;
create trigger protect_owner_profile
before update or delete on public.profiles
for each row execute function public.protect_owner_profile();

-- The owner login itself (auth.users) cannot be deleted or renamed either.
create or replace function public.protect_owner_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(old.email, '')) = 'dispatcher@techlogistics63.com' then
    if tg_op = 'DELETE' then
      raise exception 'The owner account is protected and cannot be deleted.';
    end if;
    if new.email is distinct from old.email then
      raise exception 'The owner email is protected and cannot be changed.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_owner_auth_user on auth.users;
create trigger protect_owner_auth_user
before update or delete on auth.users
for each row execute function public.protect_owner_auth_user();

-- Optional: put the owner into an existing company if the profile has none.
update public.profiles p
set company_id = (select id from public.companies order by created_at limit 1)
where p.company_id is null;

-- ---------------------------------------------------------------- email approval
-- One-time, expiring approval tokens for the ALLOW / DO NOT ALLOW links in the owner email.
-- Only the SHA-256 hash of the token is stored. RLS is ON with no policies:
-- only the service role (inside the access-approval Edge Function) can use this table.
create table if not exists public.access_approval_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  action text check (action in ('allow', 'deny')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists access_approval_tokens_one_active_idx
  on public.access_approval_tokens (profile_id)
  where used_at is null;

create index if not exists access_approval_tokens_profile_idx
  on public.access_approval_tokens (profile_id);

alter table public.access_approval_tokens enable row level security;
revoke all on table public.access_approval_tokens from public, anon, authenticated;

-- When a profile is decided (email link OR Admin & Users), close any open token.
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

-- Decides an access request from a hashed one-time token. Called only by the Edge Function.
create or replace function public.decide_access_request(p_token_hash text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  p record;
  final_role text;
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
    final_role := case
      when p.role in ('dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user') then p.role
      else 'dispatcher'
    end;
    update public.profiles
    set status = 'active', role = final_role
    where id = p.id;

    insert into public.activity (company_id, actor_email, action, entity, entity_id, detail)
    values (p.company_id, 'email-link', 'Approved', 'profiles', p.id::text,
            coalesce(p.full_name, '') || ' (' || p.email || ') allowed by email link as ' || final_role);

    return jsonb_build_object('ok', true, 'action', 'allow', 'name', p.full_name, 'email', p.email, 'role', final_role);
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
