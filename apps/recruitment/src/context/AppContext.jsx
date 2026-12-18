import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { listAllJobs, getJob as getJobApi, createJob as createJobApi, updateJob as updateJobApi, deleteJob as deleteJobApi, setJobStatus as setJobStatusApi, reopenJob as reopenJobApi, logJobAssignment, logJobCreated, logJobStatusChanged, logJobDeadlineUpdated } from '../api/jobs.js';
import { jobFromDb } from '../api/mappers.js';
import { getAppSettings, setTaDeleteEnabled as setTaDeleteEnabledApi } from '../api/settings.js';

/**
 * Thin app-wide state: role/profile come straight from real auth, jobs come
 * from the database. There is no offline/demo data — if a backend isn't
 * configured yet, pages show that plainly instead of falling back to fake data.
 */
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const auth = useAuth();

  const [liveJobs, setLiveJobs] = useState(null);
  // Whether plain TA users currently have delete access to candidates, jobs
  // and pipeline candidates — a TA Head/Super Admin-only toggle in Settings
  // (see DeleteAccessCard.jsx and migration 20261218090000_ta_delete_settings.sql).
  const [taCanDelete, setTaCanDeleteState] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (auth.configured && auth.role) {
      getAppSettings()
        .then((s) => !cancelled && setTaCanDeleteState(s.taCanDelete))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [auth.configured, auth.role]);

  const setTaDeleteEnabled = useCallback(async (enabled) => {
    const s = await setTaDeleteEnabledApi(enabled);
    setTaCanDeleteState(s.taCanDelete);
    return s.taCanDelete;
  }, []);

  const reloadJobs = useCallback(() => {
    if (!auth.configured) return Promise.resolve();
    return listAllJobs()
      .then((rows) => setLiveJobs((rows || []).map(jobFromDb)))
      .catch(() => setLiveJobs([]));
  }, [auth.configured]);

  useEffect(() => {
    let cancelled = false;
    if (auth.configured) {
      listAllJobs()
        .then((rows) => !cancelled && setLiveJobs((rows || []).map(jobFromDb)))
        .catch(() => !cancelled && setLiveJobs([]));
    }
    return () => {
      cancelled = true;
    };
  }, [auth.configured, auth.role]);

  const createJob = useCallback(
    async (payload) => {
      // A plain TA creating a job may only assign it to null or themself
      // (RLS jobs_insert_ta) — default to themself so they don't lose
      // visibility of a job they just made the moment jobs_select_ta_
      // assigned_only applies. Admin tier either sets this explicitly via
      // the Assigned TA field or leaves it genuinely unassigned.
      const withDefaultAssignment =
        auth.role === 'ta' && payload.assignedTa === undefined
          ? { ...payload, assignedTa: auth.profile?.id || null }
          : payload;
      const row = await createJobApi(withDefaultAssignment);
      const job = jobFromDb(row);
      setLiveJobs((prev) => [job, ...(prev || [])]);
      logJobCreated(job.id, {
        actorProfileId: auth.profile?.id,
        actorLabel: auth.profile?.full_name || null,
        title: job.title,
      }).catch(() => { /* activity logging is best-effort, never blocks the save */ });
      return job;
    },
    [auth.role, auth.profile]
  );

  const updateJob = useCallback(async (id, payload) => {
    const previous = (liveJobs || []).find((j) => j.id === id);
    const row = await updateJobApi(id, payload);
    const job = jobFromDb(row);
    setLiveJobs((prev) => (prev || []).map((j) => (j.id === id ? job : j)));
    // Only when the Assigned TA field was actually part of this edit (admin
    // tier only — see CreateJobDrawer) and it really changed value.
    if (payload.assignedTa !== undefined && previous && previous.assignedTa !== job.assignedTa) {
      logJobAssignment(id, {
        actorProfileId: auth.profile?.id,
        actorLabel: auth.profile?.full_name || null,
        previousTaName: previous.assignedToName || null,
        newTaName: job.assignedToName || null,
      }).catch(() => { /* activity logging is best-effort, never blocks the save */ });
    }
    return job;
  }, [liveJobs, auth.profile]);

  const deleteJob = useCallback(async (id) => {
    await deleteJobApi(id);
    setLiveJobs((prev) => (prev || []).filter((j) => j.id !== id));
  }, []);

  const setJobStatus = useCallback(async (id, status, { remarks, archiveReason } = {}) => {
    const previous = (liveJobs || []).find((j) => j.id === id);
    await setJobStatusApi(id, status, { archivedBy: status === 'archived' ? auth.profile?.id : undefined, archiveReason });
    // Setting 'closed' cascades straight to 'archived' via a DB trigger
    // (auto_archive_closed_job) in the same transaction — re-read the row so
    // the UI reflects that true final state instead of the pre-cascade one
    // the UPDATE's own RETURNING would otherwise hand back.
    const job = jobFromDb(await getJobApi(id));
    setLiveJobs((prev) => (prev || []).map((j) => (j.id === id ? job : j)));
    if (previous && previous.status !== status) {
      // Logged with the status actually requested (not the possibly-cascaded
      // final one) — the cascade logs its own "Job Archived" activity itself
      // (see the DB trigger), so this only ever records what the user did.
      logJobStatusChanged(id, {
        actorProfileId: auth.profile?.id,
        actorLabel: auth.profile?.full_name || null,
        previousStatus: previous.status,
        newStatus: status,
        remarks,
      }).catch(() => { /* activity logging is best-effort, never blocks the save */ });
    }
    return job;
  }, [liveJobs, auth.profile]);

  /** Reopens an archived job: the ORIGINAL row, restored to 'published' —
      optionally with an updated application deadline (required by the
      ReopenJobModal when the existing one has already passed). */
  const reopenJob = useCallback(async (id, { deadline } = {}) => {
    const previous = (liveJobs || []).find((j) => j.id === id);
    const row = await reopenJobApi(id, { deadline });
    const job = jobFromDb(row);
    setLiveJobs((prev) => (prev || []).map((j) => (j.id === id ? job : j)));
    logJobStatusChanged(id, {
      actorProfileId: auth.profile?.id,
      actorLabel: auth.profile?.full_name || null,
      previousStatus: previous?.status || 'archived',
      newStatus: 'published',
    }).catch(() => {});
    if (deadline !== undefined && previous && previous.deadline !== (deadline || null)) {
      logJobDeadlineUpdated(id, {
        actorProfileId: auth.profile?.id,
        actorLabel: auth.profile?.full_name || null,
        previousDeadline: previous.deadline,
        newDeadline: deadline || null,
      }).catch(() => {});
    }
    return job;
  }, [liveJobs, auth.profile]);

  const selectors = useMemo(() => {
    const allJobs = liveJobs || [];
    return {
      jobs: allJobs,
      publishedJobs: allJobs.filter((j) => !j.status || j.status === 'published'),
      jobsLoading: auth.configured && liveJobs === null,
      getJob: (id) => allJobs.find((j) => j.id === id || j.code === id) || null,
    };
  }, [auth.configured, liveJobs]);

  const value = useMemo(
    () => ({
      role: auth.role,
      profile: auth.profile,
      authConfigured: auth.configured,
      authLoading: auth.loading,
      otpRequired: auth.otpRequired,
      signOut: auth.signOut,
      reloadJobs,
      createJob,
      updateJob,
      deleteJob,
      setJobStatus,
      reopenJob,
      taCanDelete,
      setTaDeleteEnabled,
      ...selectors,
    }),
    [auth.role, auth.profile, auth.configured, auth.loading, auth.otpRequired, auth.signOut, reloadJobs, createJob, updateJob, deleteJob, setJobStatus, reopenJob, taCanDelete, setTaDeleteEnabled, selectors]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
