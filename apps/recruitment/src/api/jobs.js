import { supabase } from '../lib/supabase.js';
import { unwrap } from './client.js';

// Two FKs to profiles now exist on this table (created_by, assigned_ta), so
// each embed needs an explicit constraint-name hint — PostgREST would
// otherwise reject both as an ambiguous relationship.
const COLUMNS =
  'id, job_code, title, company, department, location, work_mode, employment_type, experience, description, responsibilities, required_skills, qualifications, preferred_skills, benefits, deadline, application_limit, interview_plan, status, created_at, ' +
  'created_by, creator:profiles!jobs_created_by_fkey(full_name), assigned_ta, assignee:profiles!jobs_assigned_ta_fkey(full_name, email)';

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
    sitting invisible to the public careers site. */
export function setJobStatus(id, status) {
  return supabase.from('jobs').update({ status }).eq('id', id).select(COLUMNS).single().then(unwrap);
}

/** Records a job assignment/reassignment in the job's activity timeline —
    the existing generic audit_logs table (entity_type 'job'), not a new
    table. RLS (audit_logs_insert_job_assignment) only lets admin tier write
    these two action types, attributed to themselves — called right after a
    successful updateJob() whose payload changed assignedTa (see
    AppContext.updateJob). Best-effort: never blocks the assignment itself. */
export function logJobAssignment(jobId, { actorProfileId, actorLabel, previousTaName, newTaName } = {}) {
  return supabase.from('audit_logs').insert({
    actor_profile_id: actorProfileId || null,
    actor_label: actorLabel || null,
    action: previousTaName ? 'job.reassigned' : 'job.assigned',
    entity_type: 'job',
    entity_id: jobId,
    previous_state: previousTaName ? { assignedTa: previousTaName } : null,
    new_state: { assignedTa: newTaName || null },
  }).then(unwrap);
}
