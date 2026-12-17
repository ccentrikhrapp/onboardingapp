-- Job Activity: widen audit_logs job-entry logging beyond just assignment
-- (job created, status changed, ... — whoever is actually authorized on
-- that job, not hardcoded to admin tier), and scope reading job-entity
-- audit rows the same way jobs themselves are scoped, so a plain TA's Job
-- Activity tab can never leak another TA's assignment history.

-- INSERT: replaces the assignment-only policy. Authorization mirrors
-- jobs_update_ta/jobs_manage_admin_tier exactly (admin tier, or the TA the
-- job is assigned to) rather than special-casing which action strings are
-- allowed — any 'job.*' action is fine as long as the actor is genuinely
-- authorized on that job.
drop policy if exists audit_logs_insert_job_assignment on audit_logs;
create policy audit_logs_insert_job_activity on audit_logs
  for insert
  with check (
    actor_profile_id = auth.uid()
    and entity_type = 'job'
    and action like 'job.%'
    and exists (
      select 1 from jobs j where j.id = entity_id
      and (is_admin_tier() or j.assigned_ta = auth.uid())
    )
  );

-- SELECT: restrictive — mirrors jobs_select_ta_assigned_only. Only bites
-- when the row is a job-entity audit row AND the caller's role is plain
-- 'ta'; every other case (non-job rows, or any other role) is unaffected,
-- so this doesn't change existing behaviour for notifications/application
-- audit entries or for hr/admin/admin_ta.
drop policy if exists audit_logs_select_job_ta_assigned_only on audit_logs;
create policy audit_logs_select_job_ta_assigned_only on audit_logs
  as restrictive
  for select
  using (
    entity_type <> 'job'
    or current_role_name() <> 'ta'
    or exists (select 1 from jobs j where j.id = entity_id and j.assigned_ta = auth.uid())
  );
