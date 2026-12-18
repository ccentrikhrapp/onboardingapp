-- TA Head / Super Admin can now grant plain TA users permission to delete
-- their own candidates (applications), job postings and pipeline candidates,
-- toggled from a single setting in the Settings page (DeleteAccessCard) —
-- rather than that being all-or-nothing admin-tier-only.
--
-- app_settings is a singleton table (one row, id always `true`) so the
-- toggle is read with a plain `select ... where id` and written with a
-- plain `update ... where id`, no edge function needed.

create table if not exists app_settings (
  id boolean primary key default true,
  ta_can_delete boolean not null default false,
  updated_by uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint app_settings_singleton check (id)
);

insert into app_settings (id) values (true) on conflict (id) do nothing;

alter table app_settings enable row level security;

-- Every signed-in staff member needs to read the toggle (it decides whether
-- their own Delete buttons even show up); admin_ta counts as staff per
-- is_staff() (20260920100000_team_auth.sql).
create policy app_settings_select_staff on app_settings
  for select using (is_staff());

-- Only Super Admin / TA Head may flip it.
create policy app_settings_update_admin_tier on app_settings
  for update using (is_admin_tier()) with check (is_admin_tier());

create or replace function ta_delete_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select ta_can_delete from app_settings where id), false);
$$;

-- --- pipeline_candidates ----------------------------------------------
-- Was Super Admin only; TA Head gets the same admin-tier delete rights as
-- jobs/applications already have. A plain TA may delete pipeline candidates
-- THEY created, only while the toggle above is on.
drop policy if exists pipeline_candidates_delete_super_admin on pipeline_candidates;
create policy pipeline_candidates_delete_admin_tier on pipeline_candidates
  for delete using (is_admin_tier());

create policy pipeline_candidates_delete_ta_scoped on pipeline_candidates
  for delete using (current_role_name() = 'ta' and ta_delete_enabled() and created_by = auth.uid());

-- --- applications (candidates) -----------------------------------------
-- admin-tier delete already covered by applications_delete_admin_tier
-- (20260915160000_applications_delete.sql). A plain TA may delete an
-- application assigned to them, only while the toggle is on.
create policy applications_delete_ta_scoped on applications
  for delete using (current_role_name() = 'ta' and ta_delete_enabled() and assigned_ta_id = auth.uid());

-- --- jobs ----------------------------------------------------------------
-- admin-tier delete already covered by jobs_manage_admin_tier
-- (20260915130001_role_hierarchy.sql, "for all"). A plain TA may delete a
-- job assigned to them, only while the toggle is on.
create policy jobs_delete_ta_scoped on jobs
  for delete using (current_role_name() = 'ta' and ta_delete_enabled() and assigned_ta = auth.uid());
