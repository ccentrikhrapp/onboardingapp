import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import HRHeader from '../../components/kit/HRHeader.jsx';
import DataGrid from '../../components/kit/DataGrid.jsx';
import Toolbar from '../../components/kit/Toolbar.jsx';
import Tag from '../../components/kit/Tag.jsx';
import Button from '../../components/kit/Button.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { listOnboardingCases, deleteEmployee } from '../../api/onboarding.js';
import { listEmployeesWithTasks } from '../../api/onboardingTasks.js';
import { formatDate } from '../../utils/format.js';
import { SkeletonPage } from '../../components/kit/Skeleton.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ROLES } from '../../constants/roles.js';

const COLUMNS = [
  { key: 'full_name', label: 'Employee', sortable: true },
  { key: 'designation', label: 'Position', sortable: true },
  { key: 'department', label: 'Department', sortable: true },
  { key: 'joining_date', label: 'Joined', sortable: true },
  { key: 'readiness', label: 'Joining readiness' },
  { key: 'actions', label: 'Actions' },
];

const DEPT_TONES = ['blue', 'violet', 'teal', 'green', 'amber'];
function deptTone(name = '') {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) % 997;
  return DEPT_TONES[h % DEPT_TONES.length];
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.round((new Date(dateStr) - Date.now()) / 86400000);
}

const resolved = (s) => s === 'completed' || s === 'not_required';
const READINESS_META = {
  employee_created: { label: 'Not started', tone: 'grey' },
  awaiting_accounts_it: { label: 'Awaiting Accounts/IT', tone: 'amber' },
  partially_completed: { label: 'In progress', tone: 'blue' },
  completed: { label: 'Ready', tone: 'green' },
  blocked: { label: 'Blocked', tone: 'red' },
};
// Same five-activity set EmployeeDetailPage/OnboardingTasksPage render —
// an employee hired before the workflow was simplified can still have task
// rows for a since-deactivated template (kept for history, never shown),
// which would otherwise leave their readiness permanently stuck on a item
// nobody can act on anymore.
const KEPT_KEYS = new Set(['email_setup', 'laptop_allocation', 'id_card_creation', 'welcome_kit', 'lunch_arrangement']);
function deriveReadiness(allTasks) {
  const tasks = allTasks.filter((t) => KEPT_KEYS.has(t.key));
  if (!tasks.length) return 'employee_created';
  if (tasks.some((t) => t.status === 'blocked')) return 'blocked';
  const required = tasks.filter((t) => t.required);
  const isDone = (list) => list.length === 0 || list.every((t) => resolved(t.status));
  const accountsItDone = isDone(required.filter((t) => t.category === 'accounts_it'));
  const arrangementsDone = isDone(required.filter((t) => t.category === 'joining_arrangements'));
  if (accountsItDone && arrangementsDone) return 'completed';
  if (!accountsItDone && !arrangementsDone) return 'awaiting_accounts_it';
  return 'partially_completed';
}

export default function HREmployeesPage() {
  const navigate = useNavigate();
  const [remote, setRemote] = useState({ loading: true, employees: [], cases: [] });
  const [selected, setSelected] = useState(() => new Set());
  const { role, hrCanDelete } = useAuth();
  const toast = useToast();

  const canDelete = role === ROLES.ADMIN || (role === ROLES.HR && hrCanDelete);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listEmployeesWithTasks(), listOnboardingCases()])
      .then(([employees, cases]) => !cancelled && setRemote({ loading: false, employees: employees || [], cases: cases || [] }))
      .catch(() => !cancelled && setRemote({ loading: false, employees: [], cases: [] }));
    return () => { cancelled = true; };
  }, []);

  const toggleSelected = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const doDelete = async (row) => {
    const ok = window.confirm(`Permanently delete ${row.full_name || 'this employee'}'s record? This removes the employee and their onboarding task history. This can't be undone.`);
    if (!ok) return;
    try {
      await deleteEmployee(row.id);
      setRemote((prev) => ({ ...prev, employees: prev.employees.filter((e) => e.id !== row.id) }));
      toast.success('Employee deleted.');
    } catch (e) {
      toast.error(e.message || 'Could not delete this employee.');
    }
  };

  const removeSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    const ok = window.confirm(
      `Permanently delete ${ids.length} employee${ids.length === 1 ? '' : 's'}? This removes each employee and their onboarding task history. This can't be undone.`
    );
    if (!ok) return;
    const deletedIds = [];
    for (const id of ids) {
      try { await deleteEmployee(id); deletedIds.push(id); } catch { /* counted below */ }
    }
    setRemote((prev) => ({ ...prev, employees: prev.employees.filter((e) => !deletedIds.includes(e.id)) }));
    setSelected(new Set());
    if (deletedIds.length === ids.length) toast.success(`${deletedIds.length} employee${deletedIds.length === 1 ? '' : 's'} deleted.`);
    else toast.error(`${deletedIds.length} of ${ids.length} deleted. The rest could not be deleted.`);
  };

  const employees = useMemo(() => remote.employees.map((e) => ({ ...e, readiness: deriveReadiness(e.onboarding_tasks || []) })), [remote.employees]);
  const { cases } = remote;
  const joiningPending = useMemo(
    () => cases.filter((c) => ['ready_for_joining', 'joining_confirmed'].includes(c.status)),
    [cases]
  );
  const view = useCollectionView(employees, {
    searchFields: ['full_name', 'employee_code', 'designation'],
    pageSize: 30,
    initialSort: { key: 'joining_date', dir: 'desc' },
  });

  const departments = useMemo(() => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(), [employees]);
  const positions = useMemo(() => [...new Set(employees.map((e) => e.designation).filter(Boolean))].sort(), [employees]);

  const [dept, setDept] = useState('all');
  const [position, setPosition] = useState('all');
  const [readiness, setReadiness] = useState('all');

  const applyDept = (v) => { setDept(v); view.setFilter('department', v); };
  const applyPosition = (v) => { setPosition(v); view.setFilter('designation', v); };
  const applyReadiness = (v) => { setReadiness(v); view.setFilter('readiness', v); };

  const chips = [
    dept !== 'all' && { key: 'dept', label: dept, onRemove: () => applyDept('all') },
    position !== 'all' && { key: 'position', label: position, onRemove: () => applyPosition('all') },
    readiness !== 'all' && { key: 'readiness', label: READINESS_META[readiness]?.label || readiness, onRemove: () => applyReadiness('all') },
  ].filter(Boolean);

  if (remote.loading) return <SkeletonPage />;

  return (
    <>
      <HRHeader title="Employees" subtitle={`${joiningPending.length} joining · ${employees.length} onboarded`} />

      {joiningPending.length > 0 && (
        <div className="hr-upnext">
          <span className="hr-upnext__label"><Icon name="Rocket" size={13} /> Joining soon</span>
          <div className="hr-upnext__list">
            {joiningPending.map((c) => {
              const d = daysUntil(c.joining_date);
              return (
                <button key={c.id} type="button" className="hr-upnext__pill" onClick={() => navigate(`/hr/candidates/${c.id}`)}>
                  {c.candidate_name}
                  {d != null && <span className={`hr-upnext__days${d <= 7 ? ' is-soon' : ''}`}>{d <= 0 ? 'now' : `${d}d`}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Toolbar
        filters={[
          { label: 'Department', value: dept, onChange: applyDept, options: departments.map((d) => ({ value: d, label: d })) },
          { label: 'Position', value: position, onChange: applyPosition, options: positions.map((p) => ({ value: p, label: p })) },
          { label: 'Readiness', value: readiness, onChange: applyReadiness, options: Object.entries(READINESS_META).map(([v, m]) => ({ value: v, label: m.label })) },
        ]}
        chips={chips}
        onClearAll={chips.length > 0 ? () => { applyDept('all'); applyPosition('all'); applyReadiness('all'); } : undefined}
        selection={canDelete && selected.size > 0 ? {
          count: selected.size,
          label: `${selected.size} employee${selected.size === 1 ? '' : 's'} selected`,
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
        empty={{ icon: 'UserRoundCheck', title: 'No employees onboarded yet', message: 'Employees appear here once joining is confirmed from a candidate’s page.' }}
        renderRow={(e) => (
          <tr key={e.id} onClick={() => navigate(`/hr/employees/${e.id}`)} style={{ cursor: 'pointer' }}>
            {canDelete && (
              <td onClick={(ev) => ev.stopPropagation()}>
                <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleSelected(e.id)} aria-label={`Select ${e.full_name}`} />
              </td>
            )}
            <td>
              <span className="hr-cell-strong">{e.full_name}</span><br />
              <span className="hr-cell-sub">{e.employee_code}</span>
            </td>
            <td className="hr-cell-strong">{e.designation || '—'}</td>
            <td>{e.department ? <Tag tone={deptTone(e.department)}>{e.department}</Tag> : <span className="hr-cell-mute">—</span>}</td>
            <td className="hr-cell-mute"><Icon name="CalendarCheck" size={13} /> {formatDate(e.joining_date)}</td>
            <td><Tag tone={READINESS_META[e.readiness].tone}>{READINESS_META[e.readiness].label}</Tag></td>
            <td>
              <span className="hr-rowactions" onClick={(ev) => ev.stopPropagation()}>
                {canDelete && (
                  <button className="hr-iconbtn" onClick={() => doDelete(e)} aria-label="Delete employee" title="Delete employee">
                    <Icon name="Trash2" size={16} />
                  </button>
                )}
                <button className="hr-iconbtn" onClick={() => navigate(`/hr/employees/${e.id}`)} aria-label="Open employee">
                  <Icon name="ChevronRight" size={17} />
                </button>
              </span>
            </td>
          </tr>
        )}
      />
    </>
  );
}
