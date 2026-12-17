-- Archived Jobs: who archived a job and when (status itself already had an
-- 'archived' enum value, just no workflow ever used it) — and a rule that
-- only admin tier can actually set that status; a plain TA keeps every
-- other status transition on their own assigned job (publish/close/reopen)
-- unchanged.

alter table jobs add column if not exists archived_at timestamptz;
alter table jobs add column if not exists archived_by uuid;
do $$ begin
  alter table jobs add constraint jobs_archived_by_fkey
    foreign key (archived_by) references profiles (id) on delete set null;
exception when duplicate_object then null;
end $$;

-- A plain TA's own update may set status to anything EXCEPT 'archived' —
-- archiving stays admin-tier only (jobs_manage_admin_tier, unchanged, still
-- has no such restriction for admin/admin_ta).
drop policy if exists jobs_update_ta on jobs;
create policy jobs_update_ta on jobs
  for update
  using (current_role_name() = 'ta' and assigned_ta = auth.uid())
  with check (current_role_name() = 'ta' and assigned_ta = auth.uid() and status <> 'archived');
