import { supabase } from '../lib/supabase.js';
import { unwrap } from './client.js';

// Three FKs to profiles now exist on this table (created_by, assigned_ta,
// archived_by), so each embed needs an explicit constraint-name hint —
// PostgREST would otherwise reject all three as an ambiguous relationship.
const COLUMNS =
  'id, job_code, title, company, department, location, work_mode, employment_type, experience, description, responsibilities, required_skills, qualifications, preferred_skills, benefits, deadline, application_limit, interview_plan, status, created_at, ' +
  'created_by, creator:profiles!jobs_created_by_fkey(full_name), assigned_ta, assignee:profiles!jobs_assigned_ta_fkey(full_name, email), archived_at, archived_by, archive_reason, archiver:profiles!jobs_archived_by_fkey(full_name, email)';

/** Excludes deadline-passed jobs even on the day they expire, ahead of the
    nightly cron job (close_expired_jobs) that formally closes their status. */

export function getJob(id) {
  return supabase.from('jobs').select(COLUMNS).eq('id', id).single().then(unwrap);
}

/** Every job regardless of status, for admin tier; a plain TA only gets
    back the jobs assigned to them (RLS jobs_select_ta_assigned_only) — no
    client-side filtering needed, the database already does it. */
export function listAllJobs() {
  return supabase
    .from('jobs')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .then(unwrap);
}

/** Accepts the UI job payload (camelCase) and stores it published. */
export function createJob(payload) {
  const row = {
    // Omitting the key (rather than sending a value) when not explicitly
    // overridden lets the database's own sequence assign JOB-00001,
    // JOB-00002, ... — it used to be stamped client-side from Date.now(),
    // which was never a real sequence at all.
    job_code: payload.jobCode || undefined,
    title: payload.title,
    company: payload.company,
    department: payload.department || null,
    location: payload.location || null,
    work_mode: payload.workMode || null,
    employment_type: payload.employmentType || null,
    experience: payload.experience || null,
    description: payload.description || null,
    responsibilities: payload.responsibilities || [],
    required_skills: payload.requiredSkills || [],
    qualifications: payload.qualifications || [],
    preferred_skills: payload.preferredSkills || [],
    benefits: payload.benefits || [],
    deadline: payload.deadline || null,
    application_limit: payload.applicationLimit ? Number(payload.applicationLimit) : null,
    interview_plan: payload.interviewPlan?.length ? payload.interviewPlan : null,
    status: payload.status || 'published',
    // A plain TA creating a job may only leave this null or set themself
    // (RLS jobs_insert_ta) — AppContext defaults it to the creator's own id
    // so they don't immediately lose visibility of a job they just made.
    assigned_ta: payload.assignedTa || null,
  };
  return supabase.from('jobs').insert(row).select(COLUMNS).single().then(unwrap);
}

/** Any TA can edit a job assigned to them; admin tier can edit any job
    (RLS jobs_update_ta / jobs_manage_admin_tier). Keeps the job_code and
    status untouched — editing details doesn't republish a closed job. */
export function updateJob(id, payload) {
  const row = {
    title: payload.title,
    company: payload.company,
    department: payload.department || null,
    location: payload.location || null,
    work_mode: payload.workMode || null,
    employment_type: payload.employmentType || null,
    experience: payload.experience || null,
    description: payload.description || null,
    responsibilities: payload.responsibilities || [],
    required_skills: payload.requiredSkills || [],
    qualifications: payload.qualifications || [],
    preferred_skills: payload.preferredSkills || [],
    benefits: payload.benefits || [],
    deadline: payload.deadline || null,
    application_limit: payload.applicationLimit ? Number(payload.applicationLimit) : null,
    interview_plan: payload.interviewPlan?.length ? payload.interviewPlan : null,
  };
  // Only sent when a manager is correcting/assigning who posted a job that
  // predates created_by being recorded (see CreateJobDrawer) — omitted
  // otherwise so a plain TA editing a job never touches attribution.
  if (payload.createdBy !== undefined) row.created_by = payload.createdBy;
  // Only sent by the Assigned TA field, which only admin tier sees/edits
  // (see CreateJobDrawer) — omitted otherwise so a plain TA's own edit of
  // their assigned job never touches the assignment itself.
  if (payload.assignedTa !== undefined) row.assigned_ta = payload.assignedTa || null;
  return supabase.from('jobs').update(row).eq('id', id).select(COLUMNS).single().then(unwrap);
}

export function deleteJob(id) {
  return supabase.from('jobs').delete().eq('id', id).then(unwrap);
}

/** A true partial update (unlike updateJob, which rewrites every field from
    its payload) — flips just the status, e.g. publishing a draft that was
    sitting invisible to the public careers site. A manually set 'closed'
    status cascades to 'archived' on its own right after, via the
    auto_archive_closed_job DB trigger (migration job_archiving_automation) —
    this function only ever writes what was actually asked for; the caller
    should re-read the row afterward to see the cascade's result. Archiving
    directly (RLS lets only admin tier actually set this) also stamps
    who/when/why, since the Archived Jobs listing needs that without a join
    through audit_logs for every row. */
export function setJobStatus(id, status, { archivedBy, archiveReason } = {}) {
  const row = { status };
  if (status === 'archived') {
    row.archived_at = new Date().toISOString();
    row.archived_by = archivedBy || null;
    row.archive_reason = archiveReason || 'manual_archive';
  }
  return supabase.from('jobs').update(row).eq('id', id).select(COLUMNS).single().then(unwrap);
}

/** Restores an archived job to 'published' — the ORIGINAL row (same Job ID,
    description, applicants, interview/activity history); never a duplicate
    posting. `deadline` is optional — pass it only when the recruiter chose
    to change it (e.g. the previous one had already expired). RLS requires no
    change here: a TA may already update any field, including status, on
    their own assigned job as long as the new status isn't 'archived'
    (jobs_update_ta) — 'published' already satisfies that. */
export function reopenJob(id, { deadline } = {}) {
  const row = { status: 'published', archived_at: null, archived_by: null, archive_reason: null };
  if (deadline !== undefined) row.deadline = deadline || null;
  return supabase.from('jobs').update(row).eq('id', id).select(COLUMNS).single().then(unwrap);
}

/** Records one job-lifecycle activity in the existing generic audit_logs
    table (entity_type 'job') — not a new table. RLS
    (audit_logs_insert_job_activity) only lets someone already authorized on
    this job (admin tier, or the TA it's assigned to) write a 'job.*' entry,
    attributed to themselves. Best-effort: never blocks the real action. */
function logJobActivity(jobId, action, { actorProfileId, actorLabel, previousState, newState, remarks } = {}) {
  return supabase.from('audit_logs').insert({
    actor_profile_id: actorProfileId || null,
    actor_label: actorLabel || null,
    action,
    entity_type: 'job',
    entity_id: jobId,
    previous_state: previousState ?? null,
    new_state: newState ?? null,
    remarks: remarks || null,
  }).then(unwrap);
}

export function logJobCreated(jobId, { actorProfileId, actorLabel, title } = {}) {
  return logJobActivity(jobId, 'job.created', { actorProfileId, actorLabel, newState: { title } });
}

export function logJobAssignment(jobId, { actorProfileId, actorLabel, previousTaName, newTaName } = {}) {
  return logJobActivity(jobId, previousTaName ? 'job.reassigned' : 'job.assigned', {
    actorProfileId, actorLabel,
    previousState: previousTaName ? { assignedTa: previousTaName } : null,
    newState: { assignedTa: newTaName || null },
  });
}

export function logJobStatusChanged(jobId, { actorProfileId, actorLabel, previousStatus, newStatus, remarks } = {}) {
  return logJobActivity(jobId, 'job.status_changed', {
    actorProfileId, actorLabel, remarks,
    previousState: { status: previousStatus }, newState: { status: newStatus },
  });
}

export function logJobDeadlineUpdated(jobId, { actorProfileId, actorLabel, previousDeadline, newDeadline } = {}) {
  return logJobActivity(jobId, 'job.deadline_updated', {
    actorProfileId, actorLabel,
    previousState: { deadline: previousDeadline }, newState: { deadline: newDeadline },
  });
}

const JOB_ACTIVITY_TONE = { published: 'blue', draft: 'grey', closed: 'amber', archived: 'grey' };

function jobActivityTitle(e) {
  if (e.action === 'job.status_changed') {
    const s = e.new_state?.status;
    const wasArchived = e.previous_state?.status === 'archived';
    if (s === 'published') return wasArchived ? 'Job Reopened' : 'Job Published';
    if (s === 'closed') return 'Job Closed';
    if (s === 'archived') return 'Job Archived';
    if (s === 'draft') return 'Job Reverted to Draft';
    return 'Job Status Changed';
  }
  if (e.action === 'job.deadline_updated') return 'Application Deadline Updated';
  return { 'job.created': 'Job Created', 'job.assigned': 'Job Assigned', 'job.reassigned': 'Job Reassigned' }[e.action] || e.action;
}

function jobActivityDescription(e) {
  const prev = e.previous_state || {};
  const next = e.new_state || {};
  const by = e.actor_label || 'someone';
  switch (e.action) {
    case 'job.created': return `${next.title ? `${next.title} job` : 'Job'} created by ${by}.`;
    case 'job.assigned': return `Job assigned to ${next.assignedTa || 'someone'} by ${by}.`;
    case 'job.reassigned': return `Job reassigned from ${prev.assignedTa || 'nobody'} to ${next.assignedTa || 'nobody'} by ${by}.`;
    case 'job.deadline_updated': return `Application deadline changed from ${prev.deadline || 'none'} to ${next.deadline || 'none'} by ${by}.`;
    case 'job.status_changed': {
      if (next.status === 'published' && prev.status === 'archived') return `Job reopened by ${by}.`;
      if (next.status === 'archived' && !e.actor_label) return `Job archived automatically${e.remarks ? ` — ${e.remarks}` : '.'}`;
      return `Job ${next.status || 'status'} by ${by}${e.remarks ? ` — ${e.remarks}` : '.'}`;
    }
    default: return e.remarks || '';
  }
}

function jobActivityTone(e) {
  if (e.action === 'job.status_changed') return JOB_ACTIVITY_TONE[e.new_state?.status] || 'blue';
  if (e.action === 'job.deadline_updated') return 'blue';
  return 'blue';
}

function candidateEventTone(type, title) {
  const t = `${type || ''} ${title || ''}`.toLowerCase();
  if (/reject|declin|not_progressing|cancel|withdraw|missed|no.show/.test(t)) return 'red';
  if (/resched/.test(t)) return 'amber';
  if (/accept|select|hire|employ|clear/.test(t)) return 'green';
  return 'blue';
}

/** One centralized job timeline, merged at read time from two EXISTING
    sources rather than written to a third table:
      - audit_logs (entity_type 'job') — job created/assigned/reassigned/
        status changes, logged above.
      - application_events for every application against this job —
        candidate/interview/offer activity the existing workflow edge
        functions (see _shared/workflow.ts's addEvent) already record.
    RLS on both tables already scopes a plain TA to only what they're
    authorized to see; this does no additional client-side filtering. */
export async function getJobActivity(jobId) {
  const [jobEvents, apps] = await Promise.all([
    supabase.from('audit_logs')
      .select('id, action, actor_label, previous_state, new_state, remarks, created_at')
      .eq('entity_type', 'job').eq('entity_id', jobId)
      .order('created_at', { ascending: false })
      .then(unwrap),
    supabase.from('applications').select('id').eq('job_id', jobId).then(unwrap),
  ]);
  const appIds = (apps || []).map((a) => a.id);
  const candidateEvents = appIds.length
    ? await supabase.from('application_events')
        .select('id, type, title, description, actor_label, created_at')
        .in('application_id', appIds)
        .order('created_at', { ascending: false })
        .then(unwrap)
    : [];
  const fromJob = (jobEvents || []).map((e) => ({
    id: `audit-${e.id}`,
    title: jobActivityTitle(e),
    description: jobActivityDescription(e),
    actor: e.actor_label || 'System',
    at: e.created_at,
    tone: jobActivityTone(e),
  }));
  const fromCandidates = (candidateEvents || []).map((e) => ({
    id: `app-${e.id}`,
    title: e.title,
    description: e.description,
    actor: e.actor_label || 'System',
    at: e.created_at,
    tone: candidateEventTone(e.type, e.title),
  }));
  return [...fromJob, ...fromCandidates].sort((a, b) => new Date(b.at) - new Date(a.at));
}
