-- Automatic job archiving (closing OR deadline expiry both land straight in
-- Archived Jobs now, no separate manual Archive click required either way)
-- plus reopening support. Business timezone is Asia/Kolkata (IST) throughout
-- — matches _shared/workflow.ts's istDateParts, used for interview emails —
-- so a job stays available through the END of its deadline date in IST, not
-- UTC midnight.

alter table jobs add column if not exists archive_reason text;

-- ---------------------------------------------------------------------------
-- Condition B — deadline expiry. Rewritten (same function name/signature, so
-- the existing cron.schedule('close-expired-jobs', ...) entry just picks up
-- this new body) to archive directly instead of only closing, and to log a
-- job-activity row so the timeline shows "Application deadline expired."
-- Still SECURITY INVOKER (default): pg_cron runs this as the role that
-- scheduled it (postgres), which already bypasses jobs'/audit_logs' RLS as
-- the table owner — same as before this change.
-- ---------------------------------------------------------------------------
create or replace function close_expired_jobs()
returns void
language plpgsql
as $$
declare
  expired record;
begin
  for expired in
    select id from jobs
    where status = 'published'
      and deadline is not null
      and deadline < (now() at time zone 'Asia/Kolkata')::date
  loop
    update jobs set
      status = 'archived', archived_at = now(), archived_by = null, archive_reason = 'deadline_expired'
    where id = expired.id;
    insert into audit_logs (actor_label, action, entity_type, entity_id, previous_state, new_state, remarks)
    values ('System', 'job.status_changed', 'job', expired.id,
            jsonb_build_object('status', 'published'), jsonb_build_object('status', 'archived'),
            'Application deadline expired.');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Condition A — a recruiter closing a job. The "Close" action itself is left
-- exactly as it was (any TA may set their own assigned job to 'closed') —
-- this trigger is what turns that into an immediate archive, as the actual
-- system of record, so RLS's existing "status <> 'archived'" restriction on
-- a plain TA's own update (jobs_update_ta, added for manual archiving) is
-- never touched: the TA still never directly writes 'archived' themselves,
-- the system does, right after.
-- ---------------------------------------------------------------------------
create or replace function auto_archive_closed_job()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'closed' and old.status is distinct from 'closed' then
    update jobs set
      status = 'archived', archived_at = now(), archived_by = auth.uid(), archive_reason = 'manual_close'
    where id = new.id;
    insert into audit_logs (actor_profile_id, actor_label, action, entity_type, entity_id, previous_state, new_state, remarks)
    values (auth.uid(), (select full_name from profiles where id = auth.uid()), 'job.status_changed', 'job', new.id,
            jsonb_build_object('status', 'closed'), jsonb_build_object('status', 'archived'), null);
  end if;
  return null;
end;
$$;

drop trigger if exists jobs_auto_archive_on_close on jobs;
create trigger jobs_auto_archive_on_close
  after update on jobs
  for each row
  execute function auto_archive_closed_job();

-- ---------------------------------------------------------------------------
-- 3.9 — reconcile jobs that were already 'closed' (manually, under the old
-- workflow) before this migration existed. Deadline-expired jobs already
-- sitting at 'published' are swept up by the very next cron tick; nothing
-- extra needed for those here. No job is deleted or has its data touched
-- beyond status/archive bookkeeping.
-- ---------------------------------------------------------------------------
update jobs set
  status = 'archived', archived_at = coalesce(archived_at, updated_at, now()),
  archive_reason = case
    when deadline is not null and deadline < (now() at time zone 'Asia/Kolkata')::date then 'deadline_expired'
    else 'manual_close'
  end
where status = 'closed';
