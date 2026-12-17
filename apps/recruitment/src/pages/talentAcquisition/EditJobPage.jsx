import { useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Button from '../../components/ta/Button.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import JobForm from '../../components/workflow/JobForm.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

/* Dedicated full-page Job Edit — replaces opening CreateJobDrawer's modal in
   "edit" mode (see TAJobsPage/TAJobDetailPage's "Edit" action). Same job id,
   same updateJob call, same validation as before; only the presentation and
   navigation changed. */
export default function EditJobPage() {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { getJob, updateJob, role } = useApp();
  const job = getJob(jobId);
  const canManageJobs = role === 'admin' || role === 'admin_ta';
  const formRef = useRef(null);

  const backTo = `/ta/jobs/${jobId}`;

  if (!job) {
    return (
      <EmptyState icon="Briefcase" title="Job not found" message="This job may have been removed."
        action={<Button variant="ghost" onClick={() => navigate('/ta/jobs')}>Back to jobs</Button>} />
    );
  }

  const save = async (payload) => {
    try {
      await updateJob(job.id, payload);
      toast.success(`${payload.title} updated.`);
      navigate(backTo);
    } catch (e) {
      toast.error(e.message || 'Could not update the job.');
    }
  };

  return (
    <div className="cx-page cx-page--form cx-compact">
      <button className="ta-link" onClick={() => navigate(backTo)} style={{ marginBottom: 14 }}>
        <Icon name="ArrowLeft" size={14} /> Back to job
      </button>

      <div className="cx-page__head">
        <h1 className="cx-page__title">Edit "{job.title}"</h1>
        <p className="cx-page__sub">
          {job.code ? `${job.code} · ` : ''}Update this job's details. Existing applications, pipeline stages and interviews stay attached — saving updates this job, it doesn't create a new one.
        </p>
      </div>

      <JobForm ref={formRef} job={job} canSetPostedBy={canManageJobs} canAssignTa={canManageJobs} onSubmit={save} sectioned />

      <div className="cx-formbar">
        <span className="cx-formbar__note">Fields marked * are required.</span>
        <span style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" onClick={() => navigate(backTo)}>Cancel</Button>
          <Button icon="Save" onClick={() => formRef.current?.submit()}>Save Changes</Button>
        </span>
      </div>
    </div>
  );
}
