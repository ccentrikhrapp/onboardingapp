import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import HRHeader from '../../components/kit/HRHeader.jsx';
import DataGrid from '../../components/kit/DataGrid.jsx';
import Toolbar from '../../components/kit/Toolbar.jsx';
import Tag from '../../components/kit/Tag.jsx';
import Button from '../../components/kit/Button.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { listOnboardingCases, deleteOnboardingCase } from '../../api/onboarding.js';
import { listAllOnboardingDocuments } from '../../api/onboardingDocuments.js';
import { ONBOARDING_STATUSES, statusMeta } from '../../constants/statuses.js';
import { formatDate } from '../../utils/format.js';
import { SkeletonPage, SkeletonBlock, SkeletonLine } from '../../components/kit/Skeleton.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ROLES } from '../../constants/roles.js';

// 'employee_created' isn't a filterable stage here — once a case reaches it
// the candidate has become an employee and belongs in the Employees list,
// not this one (see onboarding-case rows filter below).
const STAGE_FILTERS = [
  { key: 'onboarding_initiated', label: 'Initiated' },
  { key: 'documents_pending', label: 'Documents' },
  { key: 'formalities_pending', label: 'Formalities' },
  { key: 'ready_for_joining', label: 'Joining' },
];

const COLUMNS = [
  { key: 'name', label: 'Candidate', sortable: true },
  { key: 'position', label: 'Position', sortable: true },
  { key: 'hrStatus', label: 'Onboarding Stage', sortable: true },
  { key: 'joiningDate', label: 'Joining', sortable: true },
  { key: 'actions', label: '' },
];

export default function HRCandidatesPage() {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const [remote, setRemote] = useState({ loading: true, cases: [], docs: [] });
  const [selected, setSelected] = useState(() => new Set());
  const { role, hrCanDelete } = useAuth();
  const toast = useToast();

  const canDelete = role === ROLES.ADMIN || (role === ROLES.HR && hrCanDelete);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listOnboardingCases(), listAllOnboardingDocuments()])
      .then(([cases, docs]) => !cancelled && setRemote({ loading: false, cases: cases || [], docs: docs || [] }))
      .catch(() => !cancelled && setRemote({ loading: false, cases: [], docs: [] }));
    return () => { cancelled = true; };
  }, []);

  const toggleSelected = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const doDelete = async (row) => {
    const ok = window.confirm(`Permanently delete ${row.name || 'this candidate'}'s onboarding case? This removes the case and its documents. This can't be undone.`);
    if (!ok) return;
    try {
      await deleteOnboardingCase(row.id);
      setRemote((prev) => ({ ...prev, cases: prev.cases.filter((c) => c.id !== row.id) }));
      toast.success('Onboarding case deleted.');
    } catch (e) {
      toast.error(e.message || 'Could not delete this onboarding case.');
    }
  };

  const removeSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    const ok = window.confirm(
      `Permanently delete ${ids.length} onboarding case${ids.length === 1 ? '' : 's'}? This removes each case and its documents. This can't be undone.`
    );
    if (!ok) return;
    const deletedIds = [];
    for (const id of ids) {
      try { await deleteOnboardingCase(id); deletedIds.push(id); } catch { /* counted below */ }
    }
    setRemote((prev) => ({ ...prev, cases: prev.cases.filter((c) => !deletedIds.includes(c.id)) }));
    setSelected(new Set());
    if (deletedIds.length === ids.length) toast.success(`${deletedIds.length} case${deletedIds.length === 1 ? '' : 's'} deleted.`);
    else toast.error(`${deletedIds.length} of ${ids.length} deleted. The rest could not be deleted (an employee record may already exist from one).`);
  };

  // Once a case reaches 'employee_created' the candidate is an Employee now
  // — it should no longer appear in this active Onboarding list (the
  // employee record carries the onboarding history forward).
  const activeCases = useMemo(() => remote.cases.filter((c) => c.status !== 'employee_created'), [remote.cases]);

  const rows = useMemo(() => {
    const docsByCase = {};
    remote.docs.forEach((d) => {
      (docsByCase[d.onboarding_case_id] ||= []).push(d);
    });
    return activeCases.map((c) => {
      const docs = docsByCase[c.id] || [];
      const verified = docs.filter((d) => d.status === 'verified').length;
      const rejected = docs.filter((d) => d.status === 'rejected').length;
      return {
        id: c.id,
        name: c.candidate_name,
        position: c.job_title,
        department: c.department || 'General',
        joiningDate: c.joining_date,
        hrStatus: c.status,
        hrRank: ONBOARDING_STATUSES.indexOf(c.status),
        docsIssue: rejected > 0,
        docs: rejected ? { tone: 'red', text: `${rejected} rejected` }
          : docs.length && verified === docs.length ? { tone: 'green', text: 'All verified' }
          : verified ? { tone: 'amber', text: `${verified}/${docs.length} verified` }
          : { tone: 'grey', text: '—' },
      };
    });
  }, [remote]);

  const stageParam = STAGE_FILTERS.some((s) => s.key === sp.get('stage')) ? sp.get('stage') : 'all';
  const deptParam = sp.get('dept') || null;
  const [stage, setStageKey] = useState(stageParam);

  const initialFilters = {};
  if (stageParam !== 'all') {
    const rank = ONBOARDING_STATUSES.indexOf(stageParam);
    initialFilters.hrRank = (r) => r.hrRank >= rank;
  }
  if (deptParam) initialFilters.department = deptParam;

  const view = useCollectionView(rows, {
    searchFields: ['name'],
    pageSize: 30,
    initialSort: { key: 'name', dir: 'asc' },
    initialFilters,
  });

  const deptOptions = useMemo(
    () => [...new Set(rows.map((r) => r.department).filter(Boolean))].sort().map((d) => ({ value: d, label: d })),
    [rows]
  );
  const activeDept = typeof view.filters.department === 'string' ? view.filters.department : 'all';

  const setStage = (key) => {
    setStageKey(key);
    const rank = ONBOARDING_STATUSES.indexOf(key);
    view.setFilter('hrRank', key === 'all' ? 'all' : (r) => r.hrRank >= rank);
  };

  const hasFilters = stage !== 'all' || activeDept !== 'all';
  const clearAll = () => { setStage('all'); view.setFilter('department', 'all'); };

  if (remote.loading) return <SkeletonPage />;

  return (
    <>
      <HRHeader title="Candidates" subtitle="Candidates who have accepted an offer and are onboarding." />

      <Toolbar
        filters={[
          { label: 'Stage', value: stage, onChange: setStage, options: STAGE_FILTERS.map((s) => ({ value: s.key, label: s.label })) },
          { label: 'Department', value: activeDept, onChange: (v) => view.setFilter('department', v), options: deptOptions },
        ]}
        onClearAll={hasFilters ? clearAll : undefined}
        selection={canDelete && selected.size > 0 ? {
          count: selected.size,
          label: `${selected.size} candidate${selected.size === 1 ? '' : 's'} selected`,
          children: <Button variant="danger" icon="Trash2" onClick={removeSelected}>Delete Selected</Button>,
        } : undefined}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
      />

      <DataGrid
        columns={canDelete ? [{
          key: 'select',
          label: (
            <input
              type="checkbox"
              checked={view.rows.length > 0 && view.rows.every((r) => selected.has(r.id))}
              onChange={() => {
                const pageIds = view.rows.map((r) => r.id);
                const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
                setSelected((s) => {
                  const next = new Set(s);
                  if (allSelected) pageIds.forEach((id) => next.delete(id));
                  else pageIds.forEach((id) => next.add(id));
                  return next;
                });
              }}
              aria-label="Select all on this page"
            />
          ),
        }, ...COLUMNS] : COLUMNS}
        rows={view.rows}
        sort={view.sort}
        onSort={view.onSort}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
        empty={{ icon: 'Users', title: 'No candidates onboarding yet', message: 'Candidates appear here once a TA marks an offer accepted.' }}
        renderRow={(r) => {
          const meta = statusMeta(r.hrStatus);
          return (
            <tr key={r.id} onClick={() => navigate(`/hr/candidates/${r.id}`)} style={{ cursor: 'pointer' }}>
              {canDelete && (
                <td onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSelected(r.id)} aria-label={`Select ${r.name}`} />
                </td>
              )}
              <td>
                <span className="hr-cell-strong">{r.name}</span><br />
                <span className="hr-cell-sub">{r.department}</span>
              </td>
              <td className="hr-cell-mute">{r.position}</td>
              <td>
                <Tag tone={meta.tone}>{meta.label}</Tag>
                {r.docsIssue && <div className="hr-cell-sub" style={{ marginTop: 2, color: 'var(--tag-red-fg)' }}>Document rejected</div>}
              </td>
              <td className="hr-cell-mute">
                {r.joiningDate ? <span><Icon name="CalendarCheck" size={13} /> {formatDate(r.joiningDate)}</span> : 'Not set'}
              </td>
              <td>
                <span className="hr-rowactions" onClick={(e) => e.stopPropagation()}>
                  {canDelete && (
                    <button className="hr-iconbtn" onClick={() => doDelete(r)} aria-label="Delete candidate" title="Delete candidate">
                      <Icon name="Trash2" size={16} />
                    </button>
                  )}
                  <button className="hr-iconbtn" onClick={() => navigate(`/hr/candidates/${r.id}`)} aria-label="Open candidate">
                    <Icon name="ChevronRight" size={17} />
                  </button>
                </span>
              </td>
            </tr>
          );
        }}
      />
    </>
  );
}
