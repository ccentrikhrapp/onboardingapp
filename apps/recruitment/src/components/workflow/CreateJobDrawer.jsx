import { useEffect, useState } from 'react';
import { Modal } from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import { Field, Input, Select, Textarea } from '../common/Field.jsx';
import ChipsInput from '../common/ChipsInput.jsx';
import { notPastDateError, numberError } from '../../utils/validation.js';
import { listStaffForAttribution, listTAs } from '../../api/staff.js';

const DEPARTMENTS = ['Sales', 'Human Resource', 'Talent Acquisition', 'SAP ABAP', 'SAP Functional'];
const WORK_MODES = ['Hybrid', 'Remote', 'On-site'];
const EMP_TYPES = ['Full-time', 'Contract', 'Internship'];
export const COMPANIES = ['Ccentrik Infotech', 'Ccentrik Global'];

const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

// "Technical, Managerial" -> ['Technical', 'Managerial']; empty -> [] (no plan).
const planRounds = (text) => String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// Pre-fills the form when editing an existing job; blank defaults when creating.
function formFromJob(job) {
  if (!job) {
    return {
      title: '', company: COMPANIES[0], department: DEPARTMENTS[0], location: '', workMode: 'Hybrid',
      employmentType: 'Full-time', experience: '', deadline: '', applicationLimit: '',
      interviewPlan: '', assignedTa: '',
      description: '', responsibilities: '', qualifications: '',
      requiredSkills: [], preferredSkills: [], benefits: [],
    };
  }
  return {
    // No fallback to COMPANIES[0] here (unlike a brand-new job): a job that
    // predates this field must have its company actively chosen, not
    // silently defaulted, when it's next opened for editing.
    title: job.title || '', company: job.company || '', department: job.department || DEPARTMENTS[0], location: job.location || '',
    workMode: job.workMode || 'Hybrid', employmentType: job.employmentType || 'Full-time',
    // Same reasoning as company: a job from before created_by was recorded
    // shows blank here rather than quietly staying "unknown" forever.
    createdBy: job.createdBy || '',
    assignedTa: job.assignedTa || '',
    experience: job.experience || '', deadline: job.deadline || '',
    applicationLimit: job.applicationLimit != null ? String(job.applicationLimit) : '',
    interviewPlan: (job.interviewPlan || []).join(', '),
    description: job.description || '',
    responsibilities: (job.responsibilities || []).join('\n'),
    qualifications: (job.qualifications || []).join('\n'),
    requiredSkills: job.requiredSkills || [], preferredSkills: job.preferredSkills || [], benefits: job.benefits || [],
  };
}

export default function CreateJobDrawer({ open, onClose, onCreate, job = null, canSetPostedBy = false, canAssignTa = false }) {
  const isEdit = !!job;
  const showPostedBy = isEdit && canSetPostedBy;
  const [f, setF] = useState(() => formFromJob(job));
  const [errors, setErrors] = useState({});
  const [staff, setStaff] = useState([]);
  const [tas, setTas] = useState([]);
  const set = (patch) => setF((prev) => ({ ...prev, ...patch }));

  // Re-seed the form whenever a different job is opened for editing (or the
  // drawer reopens in "create" mode after being used to edit).
  useEffect(() => {
    if (open) {
      setF(formFromJob(job));
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, job?.id]);

  // Only fetched for the one case it's needed: a manager correcting/
  // assigning who posted a job (plain TAs never see this field at all).
  useEffect(() => {
    if (open && showPostedBy) {
      listStaffForAttribution().then(setStaff).catch(() => setStaff([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, showPostedBy]);

  // Assigned TA — admin tier only (see CreateJobDrawer's canAssignTa prop,
  // passed by TAJobsPage/TAJobDetailPage), shown on both create and edit.
  useEffect(() => {
    if (open && canAssignTa) {
      listTAs().then(setTas).catch(() => setTas([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canAssignTa]);

  const submit = () => {
    const e = {};
    if (!f.title.trim()) e.title = 'Job title is required.';
    if (!f.company.trim()) e.company = 'Company is required.';
    if (showPostedBy && !f.createdBy) e.createdBy = 'Please select who posted this job.';
    if (!f.location.trim()) e.location = 'Location is required.';
    if (!f.experience.trim()) e.experience = 'Experience range is required.';
    if (f.requiredSkills.length === 0) e.requiredSkills = 'Add at least one required skill.';
    // Editing doesn't re-trigger the "can't be in the past" rule for a
    // deadline the job already had — only a newly chosen date is checked.
    const deadlineUnchanged = isEdit && f.deadline === (job?.deadline || '');
    if (!f.deadline.trim()) e.deadline = 'Please select an application deadline.';
    else if (!deadlineUnchanged) {
      const deadlineMsg = notPastDateError(f.deadline, { required: true, label: 'deadline' });
      if (deadlineMsg) e.deadline = deadlineMsg;
    }
    const limitMsg = numberError(f.applicationLimit, { required: false, label: 'application limit', min: 1, integer: true });
    if (limitMsg) e.applicationLimit = limitMsg;
    const plan = planRounds(f.interviewPlan);
    if (plan.length > 8) e.interviewPlan = 'Use at most 8 rounds before HR.';
    setErrors(e);
    if (Object.keys(e).length) return;

    onCreate({
      title: f.title.trim(),
      company: f.company,
      // Omitted entirely (not even as null) when the field isn't shown, so
      // a plain TA's edit never touches attribution — see api/jobs.js.
      ...(showPostedBy ? { createdBy: f.createdBy } : {}),
      // Same reasoning — omitted when hidden, so a plain TA's own edit of
      // their assigned job never touches the assignment itself.
      ...(canAssignTa ? { assignedTa: f.assignedTa || null } : {}),
      department: f.department,
      location: f.location.trim(),
      workMode: f.workMode,
      employmentType: f.employmentType,
      experience: f.experience.trim(),
      // No same-day fallback — the TA sets this explicitly, and the required
      // validation above already guarantees it's filled in by this point.
      deadline: f.deadline,
      applicationLimit: f.applicationLimit ? Number(f.applicationLimit) : null,
      interviewPlan: planRounds(f.interviewPlan),
      description: f.description.trim() || `We are hiring a ${f.title.trim()} to join the ${f.department} team.`,
      responsibilities: lines(f.responsibilities),
      qualifications: lines(f.qualifications),
      requiredSkills: f.requiredSkills,
      preferredSkills: f.preferredSkills,
      benefits: f.benefits,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit "${job.title}"` : 'Create a new job'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button icon={isEdit ? 'Save' : 'Plus'} onClick={submit}>{isEdit ? 'Save Changes' : 'Publish Job'}</Button>
        </>
      }
    >
      <Field label="Job Title" required error={errors.title}>
        <Input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Senior Backend Engineer" error={errors.title} />
      </Field>
      <div className="form-grid">
        <Field label="Company" required error={errors.company} state={isEdit && !f.company ? 'missing' : undefined}>
          <Select value={f.company} onChange={(e) => set({ company: e.target.value })} options={COMPANIES} placeholder="Select a company…" />
        </Field>
        {showPostedBy && (
          <Field label="Posted By" required error={errors.createdBy} state={!f.createdBy ? 'missing' : undefined}>
            <Select
              value={f.createdBy}
              onChange={(e) => set({ createdBy: e.target.value })}
              options={staff.map((s) => ({ value: s.id, label: s.full_name || s.email }))}
              placeholder="Select who posted this…"
            />
          </Field>
        )}
        {canAssignTa && (
          <Field label="Assigned TA" hint="Who this job belongs to — only they (and TA Head/Super Admin) can see and work it.">
            <Select
              value={f.assignedTa}
              onChange={(e) => set({ assignedTa: e.target.value })}
              options={tas.map((t) => ({ value: t.id, label: t.full_name || t.email }))}
              placeholder="Unassigned"
            />
          </Field>
        )}
        <Field label="Department">
          <Select value={f.department} onChange={(e) => set({ department: e.target.value })} options={DEPARTMENTS} />
        </Field>
        <Field label="Location" required error={errors.location}>
          <Input value={f.location} onChange={(e) => set({ location: e.target.value })} placeholder="e.g. Bengaluru, India" error={errors.location} />
        </Field>
        <Field label="Work Mode">
          <Select value={f.workMode} onChange={(e) => set({ workMode: e.target.value })} options={WORK_MODES} />
        </Field>
        <Field label="Employment Type">
          <Select value={f.employmentType} onChange={(e) => set({ employmentType: e.target.value })} options={EMP_TYPES} />
        </Field>
        <Field label="Experience" required error={errors.experience}>
          <Input value={f.experience} onChange={(e) => set({ experience: e.target.value })} placeholder="e.g. 4–7 years" error={errors.experience} />
        </Field>
        <Field label="Application Deadline" required hint="The job auto-closes and stops accepting applications after this date." error={errors.deadline}>
          <Input type="date" value={f.deadline} onChange={(e) => set({ deadline: e.target.value })} error={errors.deadline} />
        </Field>
        <Field label="Application Limit" hint="The job stops accepting applications once this many have been submitted. Leave blank for unlimited." error={errors.applicationLimit}>
          <Input type="number" min="1" value={f.applicationLimit} onChange={(e) => set({ applicationLimit: e.target.value })} error={errors.applicationLimit} />
        </Field>
        <Field
          label="Interview rounds before HR" full
          hint="Comma-separated, in order, e.g. Technical, Managerial. HR is always added automatically as the final round. Leave blank for no fixed plan."
          error={errors.interviewPlan}
        >
          <Input value={f.interviewPlan} onChange={(e) => set({ interviewPlan: e.target.value })} error={errors.interviewPlan} placeholder="Technical, Managerial" />
        </Field>
      </div>

      <Field label="Job Description">
        <Textarea rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="A short overview of the role" />
      </Field>
      <Field label="Responsibilities" hint="One per line">
        <Textarea rows={4} value={f.responsibilities} onChange={(e) => set({ responsibilities: e.target.value })} placeholder={'Design and build services\nOwn delivery for your area'} />
      </Field>
      <Field label="Required Skills" required error={errors.requiredSkills}>
        <ChipsInput value={f.requiredSkills} onChange={(v) => set({ requiredSkills: v })} placeholder="Add a skill and press Enter" />
      </Field>
      <Field label="Preferred Skills">
        <ChipsInput value={f.preferredSkills} onChange={(v) => set({ preferredSkills: v })} placeholder="Add a skill" />
      </Field>
      <Field label="Qualifications" hint="One per line">
        <Textarea rows={2} value={f.qualifications} onChange={(e) => set({ qualifications: e.target.value })} placeholder={"Bachelor's degree in a related field"} />
      </Field>
      <Field label="Benefits">
        <ChipsInput value={f.benefits} onChange={(v) => set({ benefits: v })} placeholder="Add a benefit" />
      </Field>
    </Modal>
  );
}
