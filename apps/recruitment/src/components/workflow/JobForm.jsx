import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { Field, Input, Select, Textarea } from '../common/Field.jsx';
import ChipsInput from '../common/ChipsInput.jsx';
import Card from '../ta/Card.jsx';
import { notPastDateError, numberError } from '../../utils/validation.js';
import { listStaffForAttribution, listTAs } from '../../api/staff.js';

export const DEPARTMENTS = ['Sales', 'Human Resource', 'Talent Acquisition', 'SAP ABAP', 'SAP Functional'];
export const WORK_MODES = ['Hybrid', 'Remote', 'On-site'];
export const EMP_TYPES = ['Full-time', 'Contract', 'Internship'];
export const COMPANIES = ['Ccentrik Infotech', 'Ccentrik Global'];

const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

// "Technical, Managerial" -> ['Technical', 'Managerial']; empty -> [] (no plan).
const planRounds = (text) => String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// Pre-fills the form when editing an existing job; blank defaults when creating.
export function formFromJob(job) {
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

/* The job create/edit field set — shared by CreateJobDrawer's modal (create)
   and EditJobPage's full page (edit), so both stay on one validation/payload
   implementation. `open` only matters for a form instance that stays mounted
   while hidden (CreateJobDrawer's drawer toggling) — EditJobPage can just
   leave it true and let the `job?.id` half of the effect do the reseeding
   once the job has loaded. A parent triggers submission via `ref.current.submit()`
   (e.g. a Modal's own footer button, or a page's own Save button) rather than
   this component rendering its own submit control, so either caller can place
   Save/Cancel wherever its layout needs them. */
const JobForm = forwardRef(function JobForm(
  { job = null, open = true, canSetPostedBy = false, canAssignTa = false, onSubmit, sectioned = false },
  ref
) {
  const isEdit = !!job;
  const showPostedBy = isEdit && canSetPostedBy;
  const [f, setF] = useState(() => formFromJob(job));
  const [errors, setErrors] = useState({});
  const [staff, setStaff] = useState([]);
  const [tas, setTas] = useState([]);
  const set = (patch) => setF((prev) => ({ ...prev, ...patch }));

  // Re-seed the form whenever a different job is opened for editing (or the
  // drawer reopens in "create" mode after being used to edit), and whenever
  // a job arrives asynchronously (EditJobPage: job?.id goes from undefined to set).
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

  // Assigned TA — admin tier only (see JobForm's canAssignTa prop, passed by
  // TAJobsPage/TAJobDetailPage/EditJobPage), shown on both create and edit.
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

    onSubmit({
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

  useImperativeHandle(ref, () => ({ submit }));

  // Grouped once so both layouts (the create modal's single flowing form,
  // and EditJobPage's four labeled sections) render the exact same fields —
  // only the wrapping around them differs.
  const basicFields = (
    <>
      <Field label="Job Title" required error={errors.title} full>
        <Input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Senior Backend Engineer" error={errors.title} />
      </Field>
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
    </>
  );

  const experienceFields = (
    <>
      <Field label="Experience" required error={errors.experience}>
        <Input value={f.experience} onChange={(e) => set({ experience: e.target.value })} placeholder="e.g. 4–7 years" error={errors.experience} />
      </Field>
      <Field label="Application Limit" hint="The job stops accepting applications once this many have been submitted. Leave blank for unlimited." error={errors.applicationLimit}>
        <Input type="number" min="1" value={f.applicationLimit} onChange={(e) => set({ applicationLimit: e.target.value })} error={errors.applicationLimit} />
      </Field>
    </>
  );

  const descriptionFields = (
    <>
      <Field label="Job Description" full={sectioned}>
        <Textarea rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="A short overview of the role" />
      </Field>
      <Field label="Responsibilities" hint="One per line" full={sectioned}>
        <Textarea rows={4} value={f.responsibilities} onChange={(e) => set({ responsibilities: e.target.value })} placeholder={'Design and build services\nOwn delivery for your area'} />
      </Field>
      <Field label="Required Skills" required error={errors.requiredSkills} full={sectioned}>
        <ChipsInput value={f.requiredSkills} onChange={(v) => set({ requiredSkills: v })} placeholder="Add a skill and press Enter" />
      </Field>
      <Field label="Preferred Skills" full={sectioned}>
        <ChipsInput value={f.preferredSkills} onChange={(v) => set({ preferredSkills: v })} placeholder="Add a skill" />
      </Field>
      <Field label="Qualifications" hint="One per line" full={sectioned}>
        <Textarea rows={2} value={f.qualifications} onChange={(e) => set({ qualifications: e.target.value })} placeholder={"Bachelor's degree in a related field"} />
      </Field>
      <Field label="Benefits" full={sectioned}>
        <ChipsInput value={f.benefits} onChange={(v) => set({ benefits: v })} placeholder="Add a benefit" />
      </Field>
    </>
  );

  const recruitmentFields = (
    <>
      <Field label="Application Deadline" required hint="The job auto-closes and stops accepting applications after this date." error={errors.deadline}>
        <Input type="date" value={f.deadline} onChange={(e) => set({ deadline: e.target.value })} error={errors.deadline} />
      </Field>
      <Field
        label="Interview rounds before HR" full
        hint="Comma-separated, in order, e.g. Technical, Managerial. HR is always added automatically as the final round. Leave blank for no fixed plan."
        error={errors.interviewPlan}
      >
        <Input value={f.interviewPlan} onChange={(e) => set({ interviewPlan: e.target.value })} error={errors.interviewPlan} placeholder="Technical, Managerial" />
      </Field>
    </>
  );

  if (sectioned) {
    return (
      <>
        <Card title="Basic Job Information"><div className="form-grid">{basicFields}</div></Card>
        <Card title="Experience and Compensation"><div className="form-grid">{experienceFields}</div></Card>
        <Card title="Job Description and Requirements">{descriptionFields}</Card>
        <Card title="Recruitment Information"><div className="form-grid">{recruitmentFields}</div></Card>
      </>
    );
  }

  return (
    <>
      <div className="form-grid">
        {basicFields}
        {experienceFields}
        {recruitmentFields}
      </div>
      {descriptionFields}
    </>
  );
});

export default JobForm;
