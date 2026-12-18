-- Super Admin can always permanently delete a pre-offer candidate's
-- verification records, an onboarding case, or an employee record. A
-- single org-wide toggle (mirrors the recruitment app's
-- 20261218090000_ta_delete_settings.sql / DeleteAccessCard) lets Super
-- Admin additionally grant plain HR users the same ability, rather than
-- that being all-or-nothing admin-only.
--
-- This app has no TA-style "assigned to me" ownership model — every HR
-- user already sees the whole queue (see 20260911100500_rls.sql's header
-- comment) — so there is no per-row scoping to add on top of the toggle:
-- once granted, HR can delete any pre-offer candidate / onboarding case /
-- employee, exactly like Super Admin always could.

create table if not exists app_settings (
  id boolean primary key default true,
  hr_can_delete boolean not null default false,
  updated_by uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint app_settings_singleton check (id)
);

insert into app_settings (id) values (true) on conflict (id) do nothing;

alter table app_settings enable row level security;

-- Every signed-in staff member needs to read the toggle (it decides whether
-- their own Delete buttons even show up).
create policy app_settings_select_staff on app_settings
  for select using (current_role_name() is not null);

-- Only Super Admin may flip it.
create policy app_settings_update_admin on app_settings
  for update using (is_admin()) with check (is_admin());

create or replace function hr_delete_enabled()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select hr_can_delete from app_settings where id), false);
$$;

create or replace function can_delete_hr_data()
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_admin() or (current_role_name() = 'hr' and hr_delete_enabled());
$$;

-- ---------------------------------------------------------------------------
-- document_verification_events and employee_onboarding_events are each
-- append-only (forbid_mutation / forbid_onboarding_event_mutation raise
-- unconditionally on update/delete) — which, unmodified, also blocks the
-- ON DELETE CASCADE fired when their parent (document_verifications /
-- employees) is deleted below. Both trigger functions now check a
-- transaction-local flag so the controlled delete functions further down
-- can clear that history as part of removing its parent; a direct
-- client-side update/delete of either table (the flag unset) still hits the
-- original exception.
-- ---------------------------------------------------------------------------
create or replace function forbid_mutation()
returns trigger language plpgsql as $$
begin
  if current_setting('hr_app.delete_bypass', true) = 'on' then
    return old;
  end if;
  raise exception 'this table is append-only';
end;
$$;

create or replace function forbid_onboarding_event_mutation()
returns trigger language plpgsql as $$
begin
  if current_setting('hr_app.delete_bypass', true) = 'on' then
    return old;
  end if;
  raise exception 'this table is append-only';
end;
$$;

-- --- pre-offer candidates (document_verifications, grouped by application) --
-- "Pre-Offer Candidates" (VerificationQueuePage) is one row per
-- source_application_id even though the table itself is one row per
-- document — deleting the candidate means every document_verifications row
-- (and its event history) for that application.
create or replace function delete_pre_offer_candidate(p_application_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_delete_hr_data() then
    raise exception 'not permitted to delete this candidate';
  end if;
  perform set_config('hr_app.delete_bypass', 'on', true);
  delete from document_verification_events
    where document_verification_id in (
      select id from document_verifications where source_application_id = p_application_id
    );
  delete from document_verifications where source_application_id = p_application_id;
end;
$$;
grant execute on function delete_pre_offer_candidate(uuid) to authenticated;

-- --- onboarding case ---------------------------------------------------
-- onboarding_documents / joining_profiles (and their own child rows)
-- already cascade cleanly with no append-only table in between. The one
-- thing that must block this is an employee already created from the
-- case (employees.onboarding_case_id has no cascade/set null) — checked
-- explicitly for a clear message instead of a raw FK-violation error.
create or replace function delete_onboarding_case(p_case_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_delete_hr_data() then
    raise exception 'not permitted to delete this onboarding case';
  end if;
  if exists (select 1 from employees where onboarding_case_id = p_case_id) then
    raise exception 'This candidate already has an employee record — delete the employee record first.';
  end if;
  delete from onboarding_cases where id = p_case_id;
end;
$$;
grant execute on function delete_onboarding_case(uuid) to authenticated;

-- --- employee ------------------------------------------------------------
create or replace function delete_employee(p_employee_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_delete_hr_data() then
    raise exception 'not permitted to delete this employee';
  end if;
  perform set_config('hr_app.delete_bypass', 'on', true);
  delete from employee_onboarding_events where employee_id = p_employee_id;
  delete from employees where id = p_employee_id;
end;
$$;
grant execute on function delete_employee(uuid) to authenticated;

-- The old blanket "staff can do anything" policy covered delete too (see
-- 20260911100500_rls.sql) — replace it with explicit per-action policies so
-- delete is gated by can_delete_hr_data() like the other two entities,
-- while select/insert/update stay open to any signed-in staff member as
-- before.
drop policy if exists employees_staff_all on employees;
create policy employees_staff_select on employees
  for select using (current_role_name() is not null);
create policy employees_staff_insert on employees
  for insert with check (current_role_name() is not null);
create policy employees_staff_update on employees
  for update using (current_role_name() is not null) with check (current_role_name() is not null);
