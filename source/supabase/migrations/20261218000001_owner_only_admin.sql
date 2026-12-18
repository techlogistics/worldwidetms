-- TECH LOGISTICS63 — Owner-only administration.
-- Run this once in Supabase -> SQL Editor on an existing project.
-- Fresh projects get the same rules from supabase/schema.sql.
--
-- Rules:
-- 1. Only the owner account (dispatcher@techlogistics63.com) is an admin.
-- 2. Other users can never get Super Admin or Company Admin.
-- 3. Only the owner can approve, block, remove access or change roles.
-- 4. Other users can edit only their own name and phone.

-- Any old extra admin accounts become normal dispatchers. Owner stays Super Admin.
update public.profiles
set role = 'dispatcher'
where role = 'company_admin'
  and lower(email) <> 'dispatcher@techlogistics63.com';

update public.profiles
set role = 'dispatcher'
where role = 'super_admin'
  and lower(email) <> 'dispatcher@techlogistics63.com';

-- Only the owner account is an admin.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select role = 'super_admin' and lower(email) = 'dispatcher@techlogistics63.com'
    from public.profiles where id = auth.uid()
  ), false)
$$;

-- Profiles: a user reads own row; the owner reads all.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_admin());

-- Only the owner can change another user's role or access. Admin roles stay with the owner.
drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles for update
  using (public.is_admin() and id <> auth.uid())
  with check (
    public.is_admin()
    and id <> auth.uid()
    and role in ('dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user')
  );

-- Write access for normal roles (no company_admin).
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

-- Email link approval can grant only normal roles, never an admin role.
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
