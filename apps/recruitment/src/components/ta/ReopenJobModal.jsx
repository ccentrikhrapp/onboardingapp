import { useState } from 'react';
import { Modal } from '../common/Modal.jsx';
import Icon from '../common/Icon.jsx';
import Button from './Button.jsx';
import { Field, Input } from './Field.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate } from '../../utils/format.js';

// Same business-timezone (IST) "today" the backend uses for deadline checks
// (see _shared/workflow.ts's istTodayDateString) — a plain string compare
// against a date-only deadline, no Date() timezone pitfalls.
function todayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/* Reopens an archived job: restores the ORIGINAL row to 'published' (same
   Job ID, description, applicants, activity history — nothing duplicated).
   If the previous deadline already passed, a new, genuinely future one is
   required before the job can go live again. */
export default function ReopenJobModal({ open, job, onClose, onReopened }) {
  const { reopenJob } = useApp();
  const toast = useToast();
  const today = todayIST();
  const deadlineExpired = !!job?.deadline && job.deadline < today;
  const [deadline, setDeadline] = useState(deadlineExpired ? '' : job?.deadline || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (deadlineExpired && (!deadline || deadline <= today)) {
      setError('This job’s previous deadline has passed — set a new deadline in the future to reopen it.');
      return;
    }
    if (deadline && deadline <= today && deadline !== job.deadline) {
      setError('The application deadline must be a future date.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await reopenJob(job.id, { deadline: deadline || null });
      toast.success(`${job.title} reopened and republished.`);
      onReopened?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Could not reopen this job.');
    } finally {
      setBusy(false);
    }
  };

  if (!job) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reopen Job"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button icon="Send" onClick={submit} disabled={busy}>{busy ? 'Reopening…' : 'Reopen Job'}</Button>
        </>
      }
    >
      <Field label="Job"><Input value={`${job.title} (${job.code || job.id})`} readOnly /></Field>
      <Field
        label="Application Deadline"
        hint={deadlineExpired ? `The previous deadline (${formatDate(job.deadline)}) has passed — set a new one.` : 'Leave blank for no deadline.'}
        required={deadlineExpired}
      >
        <Input type="date" min={today} value={deadline} onChange={(e) => { setDeadline(e.target.value); setError(''); }} />
      </Field>
      <p className="ta-cell-sub" style={{ marginTop: 10 }}>
        The job is restored exactly as it was — same Job ID, description and candidate history. It goes straight back to Published and becomes visible on the main Jobs list and the public Careers page again.
      </p>
      {error && (
        <div className="ta-field__error" style={{ marginTop: 10 }}>
          <Icon name="AlertCircle" size={12} /> {error}
        </div>
      )}
    </Modal>
  );
}
