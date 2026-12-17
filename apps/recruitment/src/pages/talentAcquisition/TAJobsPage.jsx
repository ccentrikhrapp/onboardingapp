import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Toolbar from '../../components/ta/Toolbar.jsx';
import Button from '../../components/ta/Button.jsx';
import Tag from '../../components/ta/Tag.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import DataGrid from '../../components/ta/DataGrid.jsx';
import RowMenu from '../../components/ta/RowMenu.jsx';
import CreateJobDrawer from '../../components/workflow/CreateJobDrawer.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { listApplications } from '../../api/applications.js';
import { formatDate } from '../../utils/format.js';

/* "4–7 years" -> 4, so we can bucket jobs by the experience they ask for. */
const minYears = (exp) => parseInt(exp, 10) || 0;
const EXPERIENCE = {
  junior: { label: '0–3 years', match: (n) => n <= 3 },
  mid: { label: '3–6 years', match: (n) => n > 3 && n <= 6 },
  senior: { label: '6+ years', match: (n) => n > 6 },
};

const APPLICANTS = {
  some: { label: 'Has applicants', match: (n) => n > 0 },
  none: { label: 'No applicants yet', match: (n) => n === 0 },
};

// A job's own status (draft/published/closed/archived) was never shown
// anywhere in this list — only the status of applications against it — so
// there was no way to notice a job was still a draft (and so invisible to
// the public careers site) without opening Supabase directly.
const STATUS_META = {
  draft: { label: 'Draft', tone: 'grey' },
  published: { label: 'Published', tone: 'teal' },
  closed: { label: 'Closed', tone: 'red' },
  archived: { label: 'Archived', tone: 'grey' },
};

export default function TAJobsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { jobs, createJob, updateJob, deleteJob, setJobStatus, role } = useApp();
  const isSuperAdmin = role === 'admin';
  const [pickedJobs, setPickedJobs] = useState([]);
  // Which row's secondary details (company, location/mode, posted by,
  // assigned TA, apply-by) are expanded inline — one at a time, so the
  // table never needs horizontal scrolling for that information.
  const [expandedId, setExpandedId] = useState(null);
  // Every TA-workspace role can post a job; a plain TA can only edit a job
  // assigned to them (jobs_update_ta) — this list already only shows jobs
  // RLS lets them see (jobs_select_ta_assigned_only), so canEditJobs being
  // the same as canCreateJobs is still correct for every row actually
  // rendered here. Deleting a posting stays admin-tier only
  // (jobs_manage_admin_tier).
  const canCreateJobs = role === 'ta' || role === 'admin' || role === 'admin_ta';
  const canEditJobs = canCreateJobs;
  const canManageJobs = role === 'admin' || role === 'admin_ta';
  const [open, setOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [appsByJob, setAppsByJob] = useState({});

  useEffect(() => {
    listApplications()
      .then((list) => {
        const counts = {};
        (list || []).forEach((a) => { if (a.job_id) counts[a.job_id] = (counts[a.job_id] || 0) + 1; });
        setAppsByJob(counts);
      })
      .catch(() => setAppsByJob({}));
  }, []);

  // Archived jobs get their own section (see ArchivedJobsPage) — they stop
  // showing up here the moment they're archived.
  const rows = useMemo(
    () => jobs.filter((j) => j.status !== 'archived').map((j) => ({ ...j, applicants: appsByJob[j.id] || 0 })),
    [jobs, appsByJob]
  );

  const view = useCollectionView(rows, {
    searchFields: [
      'code', 'title', 'company', 'department', 'location', 'workMode', 'employmentType', 'experience', 'description', 'postedBy', 'assignedToName',
      (j) => STATUS_META[j.status]?.label || j.status || '',
      (j) => (j.requiredSkills || []).join(' '),
      (j) => (j.preferredSkills || []).join(' '),
      (j) => (j.qualifications || []).join(' '),
      (j) => (j.responsibilities || []).join(' '),
    ],
    pageSize: 30,
    // Date-wise by default — newest postings first; click a sortable column
    // header to switch (e.g. to Apply By or Applicants).
    initialSort: { key: 'createdAt', dir: 'desc' },
  });

  // Build a dropdown's options from the values that actually appear in the data.
  const optionsFor = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort().map((v) => ({ value: v, label: v }));
  const companyOptions = useMemo(() => {
    const opts = optionsFor('company');
    const unclassifiedCount = rows.filter((r) => !r.company).length;
    return unclassifiedCount ? [...opts, { value: '__unclassified', label: `Needs company (${unclassifiedCount})` }] : opts;
  }, [rows]);
  const deptOptions = useMemo(() => optionsFor('department'), [rows]);
  const modeOptions = useMemo(() => optionsFor('workMode'), [rows]);
  const typeOptions = useMemo(() => optionsFor('employmentType'), [rows]);
  const locationOptions = useMemo(() => optionsFor('location'), [rows]);
  const statusOptions = useMemo(
    () => [...new Set(rows.map((r) => r.status).filter(Boolean))].map((v) => ({ value: v, label: STATUS_META[v]?.label || v })),
    [rows]
  );

  const strFilter = (key) => (typeof view.filters[key] === 'string' ? view.filters[key] : 'all');
  const activeDept = strFilter('department');
  const activeMode = strFilter('workMode');
  const activeType = strFilter('employmentType');
  const activeLocation = strFilter('location');
  const activeStatus = strFilter('status');

  // "Needs company" is a function filter (no single column value to match),
  // so it's tracked like exp/applicants below rather than via strFilter.
  const [company, setCompanyKey] = useState('all');
  const setCompany = (key) => {
    setCompanyKey(key);
    view.setFilter('company', key === 'all' ? 'all' : key === '__unclassified' ? (r) => !r.company : key);
  };

  const [exp, setExpKey] = useState('all');
  const setExp = (key) => {
    setExpKey(key);
    view.setFilter('exp', key === 'all' ? 'all' : (r) => EXPERIENCE[key].match(minYears(r.experience)));
  };
  const [applicants, setApplicantsKey] = useState('all');
  const setApplicants = (key) => {
    setApplicantsKey(key);
    view.setFilter('applicants', key === 'all' ? 'all' : (r) => APPLICANTS[key].match(r.applicants));
  };

  const chips = [
    company !== 'all' && { key: 'company', label: company === '__unclassified' ? 'Needs company' : company, onRemove: () => setCompany('all') },
    activeDept !== 'all' && { key: 'dept', label: activeDept, onRemove: () => view.setFilter('department', 'all') },
    activeMode !== 'all' && { key: 'mode', label: activeMode, onRemove: () => view.setFilter('workMode', 'all') },
    activeType !== 'all' && { key: 'type', label: activeType, onRemove: () => view.setFilter('employmentType', 'all') },
    activeLocation !== 'all' && { key: 'loc', label: activeLocation, onRemove: () => view.setFilter('location', 'all') },
    activeStatus !== 'all' && { key: 'status', label: STATUS_META[activeStatus]?.label || activeStatus, onRemove: () => view.setFilter('status', 'all') },
    exp !== 'all' && { key: 'exp', label: EXPERIENCE[exp].label, onRemove: () => setExp('all') },
    applicants !== 'all' && { key: 'app', label: APPLICANTS[applicants].label, onRemove: () => setApplicants('all') },
  ].filter(Boolean);

  const clearAll = () => {
    setCompany('all');
    view.setFilter('department', 'all');
    view.setFilter('workMode', 'all');
    view.setFilter('employmentType', 'all');
    view.setFilter('location', 'all');
    view.setFilter('status', 'all');
    setExp('all');
    setApplicants('all');
  };

  const totalApplicants = rows.reduce((sum, r) => sum + r.applicants, 0);

  // jobs.applications has ON DELETE CASCADE — deleting a job with any
  // applications would silently take every one of them (and their
  // documents/interviews/offers/activity) with it. Blocked here rather than
  // changing that FK (a schema change the brief says to avoid) — Archive is
  // the existing non-destructive path for a job with real history.
  const removeSelectedJobs = async () => {
    const ids = [...pickedJobs];
    if (!ids.length) return;
    const blocked = ids.filter((id) => appsByJob[id] > 0);
    const deletable = ids.filter((id) => !appsByJob[id]);
    if (blocked.length) {
      toast.error(
        `${blocked.length} of ${ids.length} selected job${blocked.length === 1 ? '' : 's'} ${blocked.length === 1 ? 'has' : 'have'} candidate applications and can't be deleted — archive ${blocked.length === 1 ? 'it' : 'them'} instead.`
      );
    }
    if (!deletable.length) return;
    if (!window.confirm(`Delete ${deletable.length} job${deletable.length === 1 ? '' : 's'} with no applications? This can't be undone.`)) return;
    let done = 0;
    for (const id of deletable) {
      try { await deleteJob(id); done += 1; } catch { /* counted below */ }
    }
    setPickedJobs([]);
    if (done === deletable.length) toast.success(`${done} job${done === 1 ? '' : 's'} deleted.`);
    else toast.error(`${done} of ${deletable.length} deleted. The rest could not be deleted.`);
  };

  const removeJob = async (job) => {
    if (appsByJob[job.id] > 0) {
      toast.error(`"${job.title}" has ${appsByJob[job.id]} candidate application${appsByJob[job.id] === 1 ? '' : 's'} and can't be deleted — archive it instead to preserve those records.`);
      return;
    }
    const ok = window.confirm(`Delete "${job.title}"? This can't be undone.`);
    if (!ok) return;
    try {
      await deleteJob(job.id);
      toast.success(`${job.title} deleted.`);
    } catch (e) {
      toast.error(e.message || 'Could not delete the job.');
    }
  };

  const changeJobStatus = async (job, status) => {
    try {
      await setJobStatus(job.id, status);
      toast.success(`${job.title} is now ${STATUS_META[status]?.label.toLowerCase() || status}.`);
    } catch (e) {
      toast.error(e.message || 'Could not update the job status.');
    }
  };

  // Admin tier only (RLS jobs_update_ta now blocks a plain TA from ever
  // setting status to 'archived') — non-destructive: every candidate,
  // application, interview and activity record stays exactly as it is,
  // only the job itself stops appearing in the active list.
  const archiveJob = async (job) => {
    const ok = window.confirm(`Archive "${job.title}"? It will be removed from the active jobs list — all candidates, applications and activity are preserved and still reachable from Archived Jobs.`);
    if (!ok) return;
    const reason = window.prompt('Reason for archiving (optional):') || undefined;
    try {
      await setJobStatus(job.id, 'archived', reason);
      toast.success(`${job.title} archived.`);
    } catch (e) {
      toast.error(e.message || 'Could not archive the job.');
    }
  };

  return (
    <>
      <TAHeader title="Jobs" subtitle={`${rows.length} open positions · ${totalApplicants} applicants in total`} />

      <Toolbar
        search={{ value: view.query, onChange: view.setQuery, placeholder: 'Search by Job ID, title, department…' }}
        filters={[
          { label: 'Company', value: company, onChange: setCompany, options: companyOptions },
          { label: 'Department', value: activeDept, onChange: (v) => view.setFilter('department', v), options: deptOptions },
          { label: 'Work mode', value: activeMode, onChange: (v) => view.setFilter('workMode', v), options: modeOptions },
          { label: 'Type', value: activeType, onChange: (v) => view.setFilter('employmentType', v), options: typeOptions },
          { label: 'Location', value: activeLocation, onChange: (v) => view.setFilter('location', v), options: locationOptions },
          { label: 'Status', value: activeStatus, onChange: (v) => view.setFilter('status', v), options: statusOptions },
          { label: 'Experience', value: exp, onChange: setExp, options: Object.entries(EXPERIENCE).map(([value, g]) => ({ value, label: g.label })) },
          { label: 'Applicants', value: applicants, onChange: setApplicants, options: Object.entries(APPLICANTS).map(([value, g]) => ({ value, label: g.label })) },
        ]}
        chips={chips}
        onClearAll={chips.length > 1 ? clearAll : undefined}
        action={(
          <span style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" icon="Archive" onClick={() => navigate('/ta/jobs/archived')}>Archived Jobs</Button>
            {canCreateJobs && <Button icon="Plus" onClick={() => setOpen(true)}>Create Job</Button>}
          </span>
        )}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
      />

      {isSuperAdmin && pickedJobs.length > 0 && (
        <div className="ta-card" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <span className="ta-cell-strong">{pickedJobs.length} selected</span>
          <Button variant="danger" icon="Trash2" onClick={removeSelectedJobs}>Delete selected</Button>
          <Button variant="ghost" onClick={() => setPickedJobs([])}>Clear selection</Button>
        </div>
      )}

      {view.rows.length === 0 ? (
        <EmptyState icon="Briefcase" title="No jobs found" message="Try a different search, or create a new job." />
      ) : (
        <DataGrid
          columns={[
            ...(isSuperAdmin ? [{
              key: 'select',
              label: (
                <input
                  type="checkbox"
                  checked={view.rows.length > 0 && view.rows.every((r) => pickedJobs.includes(r.id))}
                  onChange={() => {
                    const pageIds = view.rows.map((r) => r.id);
                    const allSelected = pageIds.length > 0 && pageIds.every((id) => pickedJobs.includes(id));
                    setPickedJobs((prev) => (allSelected ? prev.filter((id) => !pageIds.includes(id)) : [...new Set([...prev, ...pageIds])]));
                  }}
                  aria-label="Select all on this page"
                />
              ),
            }] : []),
            { key: 'code', label: 'Job ID', sortable: true },
            { key: 'job', label: 'Job Title' },
            { key: 'department', label: 'Department', sortable: true },
            { key: 'experience', label: 'Experience', sortable: true },
            { key: 'applicants', label: 'Applicants', sortable: true },
            { key: 'status', label: 'Status', sortable: true },
            { key: 'createdAt', label: 'Posted On', sortable: true },
            { key: 'actions', label: '' },
          ]}
          rows={view.rows}
          sort={view.sort}
          onSort={view.onSort}
          pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
          empty={{ icon: 'Briefcase', title: 'No jobs found', message: 'Try a different search, or create a new job.' }}
          renderRow={(j) => {
            const expanded = expandedId === j.id;
            return (
              <Fragment key={j.id}>
                <tr onClick={() => navigate(`/ta/jobs/${j.id}`)} style={{ cursor: 'pointer' }}>
                  {isSuperAdmin && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox" aria-label={`Select ${j.title}`}
                        checked={pickedJobs.includes(j.id)}
                        onChange={() => setPickedJobs((p) => (p.includes(j.id) ? p.filter((x) => x !== j.id) : [...p, j.id]))}
                      />
                    </td>
                  )}
                  <td className="ta-cell-strong">{j.code || '—'}</td>
                  <td>
                    <span className="ta-cell-cand__name">{j.title}{j.custom ? ' ' : ''}{j.custom && <Tag tone="blue">New</Tag>}</span>
                  </td>
                  <td className="ta-cell-mute">{j.department}</td>
                  <td className="ta-cell-mute">{j.experience || '—'}</td>
                  <td><Tag tone={j.applicants ? 'blue' : 'grey'}>{j.applicants}</Tag></td>
                  <td><Tag tone={STATUS_META[j.status]?.tone || 'grey'}>{STATUS_META[j.status]?.label || j.status}</Tag></td>
                  <td className="ta-cell-mute">{formatDate(j.createdAt)}</td>
                  <td>
                    <span className="ta-rowactions" onClick={(e) => e.stopPropagation()}>
                      <RowMenu items={[
                        ...(canEditJobs ? [{ label: 'Edit', icon: 'Pencil', onClick: () => setEditingJob(j) }] : []),
                        ...(canEditJobs && j.status === 'draft' ? [{ label: 'Publish', icon: 'Send', onClick: () => changeJobStatus(j, 'published') }] : []),
                        ...(canEditJobs && j.status === 'published' ? [{ label: 'Close', icon: 'XCircle', onClick: () => changeJobStatus(j, 'closed') }] : []),
                        ...(canEditJobs && j.status === 'closed' ? [{ label: 'Reopen', icon: 'Send', onClick: () => changeJobStatus(j, 'published') }] : []),
                        ...(canManageJobs && j.status === 'closed' ? [{ label: 'Archive', icon: 'Archive', onClick: () => archiveJob(j) }] : []),
                        ...(canManageJobs ? [{ label: 'Delete', icon: 'Trash2', danger: true, onClick: () => removeJob(j) }] : []),
                      ]} />
                      <button
                        className="ta-iconbtn" aria-label={expanded ? 'Hide details' : 'Show more details'}
                        onClick={(e) => { e.stopPropagation(); setExpandedId(expanded ? null : j.id); }}
                      >
                        <Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={17} />
                      </button>
                    </span>
                  </td>
                </tr>
                {expanded && (
                  <tr className="ta-row-expanded" onClick={(e) => e.stopPropagation()}>
                    <td colSpan={isSuperAdmin ? 8 : 7}>
                      <div className="ta-row-expanded__grid">
                        <div><span className="ta-cell-sub">Company</span><br />{j.company ? j.company : <Tag tone="amber">Needs company</Tag>}</div>
                        <div><span className="ta-cell-sub">Location / Mode</span><br />{j.location || '—'}{j.workMode ? ` · ${j.workMode}` : ''}{j.employmentType ? ` · ${j.employmentType}` : ''}</div>
                        <div><span className="ta-cell-sub">Posted By</span><br />{j.postedBy ? j.postedBy : <Tag tone="amber">Unknown</Tag>}</div>
                        {canManageJobs && (
                          <div><span className="ta-cell-sub">Assigned TA</span><br />{j.assignedToName ? j.assignedToName : <Tag tone="amber">Unassigned</Tag>}</div>
                        )}
                        <div><span className="ta-cell-sub">Apply By</span><br />{formatDate(j.deadline)}</div>
                      </div>
                      <Button variant="ghost" iconRight="ArrowRight" onClick={() => navigate(`/ta/jobs/${j.id}`)}>Open full job details</Button>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          }}
        />
      )}

      <CreateJobDrawer
        open={open}
        canAssignTa={canManageJobs}
        onClose={() => setOpen(false)}
        onCreate={async (payload) => {
          try {
            const job = await createJob(payload);
            setOpen(false);
            toast.success(`${job.title} published (${job.code || job.id}).`);
          } catch (e) {
            toast.error(e.message || 'Could not create the job.');
          }
        }}
      />

      <CreateJobDrawer
        open={!!editingJob}
        job={editingJob}
        canSetPostedBy={canManageJobs}
        canAssignTa={canManageJobs}
        onClose={() => setEditingJob(null)}
        onCreate={async (payload) => {
          try {
            const job = await updateJob(editingJob.id, payload);
            setEditingJob(null);
            toast.success(`${job.title} updated.`);
          } catch (e) {
            toast.error(e.message || 'Could not update the job.');
          }
        }}
      />
    </>
  );
}
