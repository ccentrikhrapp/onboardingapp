-- Job assignment: a per-job "assigned_ta" owner, plus RLS that scopes a
-- plain TA's visibility and edit rights to only their own assigned jobs.
-- TA Head / Super Admin (is_admin_tier()) are unaffected: they already see
-- and manage every job, any status, via the existing jobs_manage_admin_tier
-- policy — nothing here changes that.
--
-- Confirmed bug this fixes: jobs_select_published's `status = 'published'
-- or is_staff()` clause lets ANY staff role (including plain 'ta') see
-- every job regardless of assignment (src/api/jobs.js's listAllJobs() even
-- says so in its own comment). jobs_update_ta similarly let any plain TA
-- edit any job ("collaborative workflow" — see 20261125070000's comment).
-- Both are intentionally narrowed here to assigned-only for the 'ta' role.

alter table jobs add column if not exists assigned_ta uuid;
do $$ begin
  alter table jobs add constraint jobs_assigned_ta_fkey
    foreign key (assigned_ta) references profiles (id) on delete set null;
exception when duplicate_object then null;
end $$;
create index if not exists jobs_assigned_ta_idx on jobs (assigned_ta);

-- Backfill: a job a plain TA already posted (created_by = them) defaults to
-- assigned to them, so the SELECT/UPDATE restriction below doesn't instantly
-- hide a job from the very person who made it. Anything posted by
-- admin/admin_ta/hr, or with no recorded creator, is left unassigned —
-- admin tier already sees everything regardless, and there's no TA to
-- sensibly default an unattributed job to.
update jobs set assigned_ta = created_by
where assigned_ta is null
  and created_by in (select id from profiles where role = 'ta');

-- SELECT: a restrictive policy narrows what the existing permissive
-- policies (jobs_select_published, jobs_manage_admin_tier) already allow.
-- It only changes anything when the CALLER's own role is 'ta' — for every
-- other role `current_role_name() <> 'ta'` is true and this policy has no
-- effect, so candidates/hr/admin/admin_ta are untouched.
drop policy if exists jobs_select_ta_assigned_only on jobs;
create policy jobs_select_ta_assigned_only on jobs
  as restrictive
  for select
  using (current_role_name() <> 'ta' or assigned_ta = auth.uid());

-- UPDATE: replaces the "any TA can edit any job" policy — a plain TA may
-- now only edit a job assigned to them.
drop policy if exists jobs_update_ta on jobs;
create policy jobs_update_ta on jobs
  for update
  using (current_role_name() = 'ta' and assigned_ta = auth.uid())
  with check (current_role_name() = 'ta' and assigned_ta = auth.uid());

-- INSERT: a plain TA creating a job may only assign it to themself (or
-- leave it unassigned) — assigning to someone else, at creation or later,
-- stays admin-tier only.
drop policy if exists jobs_insert_ta on jobs;
create policy jobs_insert_ta on jobs
  for insert
  with check (current_role_name() = 'ta' and (assigned_ta is null or assigned_ta = auth.uid()));

-- Job assignment/reassignment is written to the existing generic audit_logs
-- table (entity_type = 'job') rather than a new table — it's already
-- append-only and indexed by (entity_type, entity_id, created_at), which is
-- exactly what a job activity timeline needs later. Only TA Head/Super
-- Admin may write these two action types, and only attributed to themselves.
drop policy if exists audit_logs_insert_job_assignment on audit_logs;
create policy audit_logs_insert_job_assignment on audit_logs
  for insert
  with check (
    is_admin_tier()
    and actor_profile_id = auth.uid()
    and entity_type = 'job'
    and action in ('job.assigned', 'job.reassigned')
  );
