import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../components/ta/Button.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Toolbar from '../../components/ta/Toolbar.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import DataGrid from '../../components/ta/DataGrid.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { formatDate } from '../../utils/format.js';

/* Non-destructive: an archived job is just jobs.status = 'archived' — every
   candidate, application, interview and activity record is untouched and
   still reachable by opening the job (TAJobDetailPage). This page is read-
   only by design: there's no Restore Job workflow (none exists elsewhere in
   the app, and the brief says not to add one unless already supported).
   RLS already scopes `jobs` correctly per role (jobs_select_ta_assigned_
   only for a plain TA, jobs_manage_admin_tier for admin tier) — no
   additional filtering needed beyond status here. */
export default function ArchivedJobsPage() {
  const navigate = useNavigate();
  const { jobs } = useApp();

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
              <td>
                <Button variant="ghost" iconRight="ChevronRight" onClick={(e) => { e.stopPropagation(); navigate(`/ta/jobs/${j.id}`); }}>
                  Open
                </Button>
              </td>
            </tr>
          )}
        />
      )}
    </>
  );
}
