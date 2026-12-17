import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../components/ta/Button.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Toolbar from '../../components/ta/Toolbar.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import DataGrid from '../../components/ta/DataGrid.jsx';
import ReopenJobModal from '../../components/ta/ReopenJobModal.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { formatDate } from '../../utils/format.js';

const ARCHIVE_REASON_LABEL = {
  manual_close: 'Manually Closed',
  deadline_expired: 'Deadline Expired',
  manual_archive: 'Manually Archived',
};

/* Non-destructive: an archived job is just jobs.status = 'archived' — every
   candidate, application, interview and activity record is untouched and
   still reachable by opening the job (TAJobDetailPage). A job lands here
   automatically now, either by closing (cascades via the auto_archive_
   closed_job DB trigger) or by its application deadline expiring (the
   close_expired_jobs cron) — see migration job_archiving_automation.
   RLS already scopes `jobs` correctly per role (jobs_select_ta_assigned_
   only for a plain TA, jobs_manage_admin_tier for admin tier) — no
   additional filtering needed beyond status here. */
export default function ArchivedJobsPage() {
  const navigate = useNavigate();
  const { jobs, role } = useApp();
  const canReopen = role === 'ta' || role === 'admin_ta' || role === 'admin';
  const [reopening, setReopening] = useState(null);

  const rows = useMemo(() => jobs.filter((j) => j.status === 'archived'), [jobs]);

  const view = useCollectionView(rows, {
    searchFields: ['code', 'title', 'company', 'department', 'assignedToName', 'archivedBy'],
    pageSize: 30,
    initialSort: { key: 'archivedAt', dir: 'desc' },
  });

  return (
    <>
      <TAHeader
        title="Archived Jobs"
        subtitle={`${rows.length} archived job${rows.length === 1 ? '' : 's'}`}
        backTo="/ta/jobs"
        backLabel="Jobs"
      />

      <Toolbar
        search={{ value: view.query, onChange: view.setQuery, placeholder: 'Search by Job ID, title, department…' }}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
      />

      {view.rows.length === 0 ? (
        <EmptyState icon="Archive" title="No archived jobs" message="Jobs closed and archived from the Jobs list will show up here." />
      ) : (
        <DataGrid
          columns={[
            { key: 'code', label: 'Job ID', sortable: true },
            { key: 'job', label: 'Job' },
            { key: 'department', label: 'Department', sortable: true },
            { key: 'assignedToName', label: 'Assigned TA', sortable: true },
            { key: 'deadline', label: 'Closing Date', sortable: true },
            { key: 'archivedAt', label: 'Archived', sortable: true },
            { key: 'archiveReason', label: 'Archive Reason', sortable: true },
            { key: 'actions', label: '' },
          ]}
          rows={view.rows}
          sort={view.sort}
          onSort={view.onSort}
          pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
          empty={{ icon: 'Archive', title: 'No archived jobs', message: 'Jobs closed and archived from the Jobs list will show up here.' }}
          renderRow={(j) => (
            <tr key={j.id} onClick={() => navigate(`/ta/jobs/${j.id}`)} style={{ cursor: 'pointer' }}>
              <td className="ta-cell-strong">{j.code || '—'}</td>
              <td>
                <span className="ta-cell-cand__name">{j.title}</span><br />
                <span className="ta-cell-cand__sub">{j.company || '—'}</span>
              </td>
              <td className="ta-cell-mute">{j.department}</td>
              <td className="ta-cell-mute">{j.assignedToName || 'Unassigned'}</td>
              <td className="ta-cell-mute">{formatDate(j.deadline)}</td>
              <td>
                <span className="ta-cell-strong">{formatDate(j.archivedAt)}</span><br />
                <span className="ta-cell-sub">{j.archivedBy ? `by ${j.archivedBy}` : ''}</span>
              </td>
              <td className="ta-cell-mute">{ARCHIVE_REASON_LABEL[j.archiveReason] || 'Manually Archived'}</td>
              <td onClick={(e) => e.stopPropagation()}>
                <span style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                  {canReopen && (
                    <Button variant="ghost" icon="Send" onClick={() => setReopening(j)}>Reopen</Button>
                  )}
                  <Button variant="ghost" iconRight="ChevronRight" onClick={() => navigate(`/ta/jobs/${j.id}`)}>
                    Open
                  </Button>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      <ReopenJobModal open={!!reopening} job={reopening} onClose={() => setReopening(null)} />
    </>
  );
}
