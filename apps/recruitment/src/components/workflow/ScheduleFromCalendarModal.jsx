import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import { Field, Select } from '../ta/Field.jsx';
import ScheduleInterviewModal from './ScheduleInterviewModal.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { listApplications } from '../../api/applications.js';
import { listInterviewRounds, scheduleInterview } from '../../api/interviews.js';

// A candidate is only offered here once they're actually in the interview
// stage of the pipeline — same stage CandidateStageDetailPage's own
// "Schedule Interview" action is only ever reachable from; this isn't a new
// eligibility rule, just the existing one applied before this list is built
// instead of after a candidate is already open.
const ELIGIBLE_STATUSES = new Set(['INTERVIEW_PLANNING', 'INTERVIEW_IN_PROGRESS']);

function candidateLabel(a) {
  const name = `${a.candidates?.first_name || ''} ${a.candidates?.last_name || ''}`.trim();
  return `${name || a.candidates?.email || 'Candidate'} (${a.application_code})`;
}

/* The Interview Calendar's own entry point into scheduling: pick a job, then
   an eligible candidate for it, then hand off to the exact same
   ScheduleInterviewModal every candidate-profile page already uses (same
   validation, same schedule-interview call, same activity logging via that
   edge function's own addEvent — nothing new is written anywhere). */
export default function ScheduleFromCalendarModal({ open, onClose, initialDate, onScheduled }) {
  const { jobs } = useApp();
  const toast = useToast();
  const [jobId, setJobId] = useState('');
  const [applications, setApplications] = useState(null);
  const [applicationId, setApplicationId] = useState('');
  const [rounds, setRounds] = useState(null);
  const [busy, setBusy] = useState(false);

  const eligibleJobs = useMemo(() => jobs.filter((j) => j.status !== 'archived'), [jobs]);

  useEffect(() => {
    if (!open) { setJobId(''); setApplications(null); setApplicationId(''); setRounds(null); }
  }, [open]);

  useEffect(() => {
    if (!jobId) { setApplications(null); setApplicationId(''); return; }
    setApplications(null);
    setApplicationId('');
    listApplications()
      .then((list) => setApplications((list || []).filter((a) => a.job_id === jobId && ELIGIBLE_STATUSES.has(a.status))))
      .catch(() => setApplications([]));
  }, [jobId]);

  useEffect(() => {
    if (!applicationId) { setRounds(null); return; }
    setRounds(null);
    listInterviewRounds(applicationId).then(setRounds).catch(() => setRounds([]));
  }, [applicationId]);

  const job = eligibleJobs.find((j) => j.id === jobId);
  const application = (applications || []).find((a) => a.id === applicationId);
  const plan = job?.interviewPlan ?? null;
  const nextSlot = (rounds?.length || 0) + 1;
  const plannedRound = plan
    ? nextSlot <= plan.length ? { name: plan[nextSlot - 1], isHr: false } : { name: 'HR Final Interview', isHr: true }
    : null;

  const doSchedule = async (payload) => {
    setBusy(true);
    try {
      const result = await scheduleInterview({ applicationId, ...payload });
      if (result.emailStatus === 'queued') {
        toast.success(`Interview scheduled. The invitation is being sent to ${result.candidateEmail}.`);
      } else if (result.emailStatus === 'no_email') {
        toast.success('Interview scheduled. This candidate has no email on file, so no invitation was sent.');
      } else {
        toast.success('Interview scheduled.');
      }
      onScheduled?.();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Could not schedule the interview.');
    } finally {
      setBusy(false);
    }
  };

  // Once a candidate is picked (and their round count has loaded), hand off
  // entirely to the real scheduling form — this picker's own Modal steps
  // aside rather than nesting two dialogs.
  if (applicationId && rounds !== null) {
    return (
      <ScheduleInterviewModal
        open={open} onClose={onClose}
        roundNumber={nextSlot} plannedRound={plannedRound} busy={busy} onSchedule={doSchedule}
        candidateEmail={application?.candidates?.email}
        initialDate={initialDate}
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule Interview"
      footer={<Button variant="secondary" onClick={onClose}>Cancel</Button>}
    >
      <Field label="Job" required>
        <Select
          value={jobId} placeholder="Select a job…"
          options={eligibleJobs.map((j) => ({ value: j.id, label: `${j.title}${j.code ? ` (${j.code})` : ''}` }))}
          onChange={(e) => setJobId(e.target.value)}
        />
      </Field>
      {jobId && (
        <Field
          label="Candidate" required
          hint={applications && applications.length === 0 ? 'No candidates for this job are currently in the interview stage.' : undefined}
        >
          <Select
            value={applicationId} placeholder={applications === null ? 'Loading…' : 'Select a candidate…'}
            options={(applications || []).map((a) => ({ value: a.id, label: candidateLabel(a) }))}
            onChange={(e) => setApplicationId(e.target.value)}
          />
        </Field>
      )}
    </Modal>
  );
}
