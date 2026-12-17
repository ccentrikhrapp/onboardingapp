import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { listAllJobs, createJob as createJobApi, updateJob as updateJobApi, deleteJob as deleteJobApi, setJobStatus as setJobStatusApi, logJobAssignment, logJobCreated, logJobStatusChanged } from '../api/jobs.js';
import { jobFromDb } from '../api/mappers.js';

/**
 * Thin app-wide state: role/profile come straight from real auth, jobs come
 * from the database. There is no offline/demo data — if a backend isn't
 * configured yet, pages show that plainly instead of falling back to fake data.
 */
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const auth = useAuth();

  const [liveJobs, setLiveJobs] = useState(null);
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

  const setJobStatus = useCallback(async (id, status, remarks) => {
    const previous = (liveJobs || []).find((j) => j.id === id);
    const row = await setJobStatusApi(id, status, { archivedBy: status === 'archived' ? auth.profile?.id : undefined });
    const job = jobFromDb(row);
    setLiveJobs((prev) => (prev || []).map((j) => (j.id === id ? job : j)));
    if (previous && previous.status !== job.status) {
      logJobStatusChanged(id, {
        actorProfileId: auth.profile?.id,
        actorLabel: auth.profile?.full_name || null,
        previousStatus: previous.status,
        newStatus: job.status,
        remarks,
      }).catch(() => { /* activity logging is best-effort, never blocks the save */ });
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
      ...selectors,
    }),
    [auth.role, auth.profile, auth.configured, auth.loading, auth.otpRequired, auth.signOut, reloadJobs, createJob, updateJob, deleteJob, setJobStatus, selectors]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
