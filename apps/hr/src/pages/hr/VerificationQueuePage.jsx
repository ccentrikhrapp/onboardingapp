import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import HRHeader from '../../components/kit/HRHeader.jsx';
import Card from '../../components/kit/Card.jsx';
import Tag from '../../components/kit/Tag.jsx';
import Button from '../../components/kit/Button.jsx';
import DataGrid from '../../components/kit/DataGrid.jsx';
import Toolbar from '../../components/kit/Toolbar.jsx';
import Icon from '../../components/common/Icon.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { listVerifications, deletePreOfferCandidate } from '../../api/verification.js';
import { listOnboardingCases } from '../../api/onboarding.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ROLES } from '../../constants/roles.js';

/* Group the flat document_verifications rows into one row per candidate
   application — this is the "Pre-Offer Candidates" queue (docs/requirements/
   03-recruitment-hr-integration.md §10). */
function groupByApplication(rows) {
  const byApp = new Map();
  for (const r of rows) {
    if (!byApp.has(r.source_application_id)) {
      byApp.set(r.source_application_id, {
        applicationId: r.source_application_id,
        candidateName: r.candidate_name,
        jobTitle: r.job_title,
        applicationCode: r.application_code,
        docs: [],
      });
    }
    byApp.get(r.source_application_id).docs.push(r);
  }
  return [...byApp.values()].map((g) => {
    const total = g.docs.length;
    const approved = g.docs.filter((d) => d.status === 'approved').length;
    const rejected = g.docs.filter((d) => d.status === 'rejected' || d.status === 'reupload_required').length;
    const pending = total - approved - rejected;
    const receivedOn = g.docs.reduce((min, d) => (!min || d.created_at < min ? d.created_at : min), null);
    return { ...g, total, approved, rejected, pending, verified: approved === total, receivedOn };
  });
}

const COLUMNS = [
  { key: 'candidateName', label: 'Candidate', sortable: true },
  { key: 'jobTitle', label: 'Job Applied', sortable: true },
  { key: 'receivedOn', label: 'Received On', sortable: true },
  { key: 'status', label: 'Document Status' },
  { key: 'actions', label: '' },
];

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function VerificationQueuePage() {
  const navigate = useNavigate();
  const { role, hrCanDelete } = useAuth();
  const toast = useToast();
  const [rawRows, setRawRows] = useState(null);
  const [onboardedAppIds, setOnboardedAppIds] = useState(() => new Set());
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Set());

  const canDelete = role === ROLES.ADMIN || (role === ROLES.HR && hrCanDelete);

  useEffect(() => {
    let cancelled = false;
    listVerifications()
      .then((data) => !cancelled && setRawRows(data || []))
      .catch((e) => !cancelled && setError(e.message || 'Could not load the pre-offer candidates.'));
    // Once an application has an onboarding case, the offer has been
    // accepted and it belongs in the Onboarding list, not here — see
    // VerificationQueuePage in the project plan for why this is a missing
    // display filter, not a data problem.
    listOnboardingCases()
      .then((cases) => !cancelled && setOnboardedAppIds(new Set((cases || []).map((c) => c.source_application_id))))
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const groups = useMemo(
    () => groupByApplication(rawRows || []).filter((g) => !onboardedAppIds.has(g.applicationId)),
    [rawRows, onboardedAppIds]
  );

  const toggleSelected = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const doDelete = async (g) => {
    const ok = window.confirm(`Permanently delete ${g.candidateName || 'this candidate'}'s pre-offer documents? This removes every document and its review history for this application. This can't be undone.`);
    if (!ok) return;
    try {
      await deletePreOfferCandidate(g.applicationId);
      setRawRows((prev) => (prev || []).filter((r) => r.source_application_id !== g.applicationId));
      toast.success('Candidate deleted.');
    } catch (e) {
      toast.error(e.message || 'Could not delete this candidate.');
    }
  };

  const removeSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    const ok = window.confirm(
      `Permanently delete ${ids.length} candidate${ids.length === 1 ? '' : 's'}' pre-offer document${ids.length === 1 ? '' : 's'}? This removes each application's documents and review history. This can't be undone.`
    );
    if (!ok) return;
    const deletedIds = [];
    for (const id of ids) {
      try { await deletePreOfferCandidate(id); deletedIds.push(id); } catch { /* counted below */ }
    }
    setRawRows((prev) => (prev || []).filter((r) => !deletedIds.includes(r.source_application_id)));
    setSelected(new Set());
    if (deletedIds.length === ids.length) toast.success(`${deletedIds.length} candidate${deletedIds.length === 1 ? '' : 's'} deleted.`);
    else toast.error(`${deletedIds.length} of ${ids.length} deleted. The rest could not be deleted.`);
  };

  const view = useCollectionView(groups, {
    searchFields: ['candidateName', 'jobTitle', 'applicationCode'],
    pageSize: 20,
    initialSort: { key: 'receivedOn', dir: 'desc' },
  });

  const statusFilter = typeof view.filters.docStatus === 'string' ? view.filters.docStatus : 'all';
  const setStatusFilter = (key) =>
    view.setFilter('docStatus', key === 'all' ? 'all' : (g) => (key === 'verified' ? g.verified : !g.verified));

  return (
    <div>
      <HRHeader title="Pre-Offer Candidates" subtitle="Candidates whose pre-offer documents are awaiting HR verification." />

      {error && <Card><p className="text-secondary">{error}</p></Card>}

      <Toolbar
        search={{ value: view.query, onChange: view.setQuery, placeholder: 'Search by candidate, job, or application ID…' }}
        filters={[
          { label: 'Status', value: statusFilter, onChange: setStatusFilter, options: [
            { value: 'verified', label: 'Verified' },
            { value: 'action', label: 'Action required' },
          ] },
        ]}
        onClearAll={(view.query || statusFilter !== 'all') ? () => { view.setQuery(''); setStatusFilter('all'); } : undefined}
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
              checked={view.rows.length > 0 && view.rows.every((r) => selected.has(r.applicationId))}
              onChange={() => {
                const pageIds = view.rows.map((r) => r.applicationId);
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
        loading={rawRows === null}
        sort={view.sort}
        onSort={view.onSort}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
        empty={{
          icon: 'ClipboardCheck',
          title: 'Nothing to verify right now',
          message: 'Documents appear here automatically as soon as a candidate uploads them in the recruitment application.',
        }}
        renderRow={(g) => (
          <tr key={g.applicationId} onClick={() => navigate(`/hr/applications/${g.applicationId}`)} style={{ cursor: 'pointer' }}>
            {canDelete && (
              <td onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={selected.has(g.applicationId)} onChange={() => toggleSelected(g.applicationId)} aria-label={`Select ${g.candidateName || 'candidate'}`} />
              </td>
            )}
            <td>
              <span className="hr-cell-cand__name">{g.candidateName || 'Candidate'}</span><br />
              <span className="hr-cell-sub">{g.applicationCode}</span>
            </td>
            <td className="hr-cell-strong">{g.jobTitle}</td>
            <td className="hr-cell-mute">{formatDate(g.receivedOn)}</td>
            <td>
              <Tag tone={g.verified ? 'green' : g.rejected ? 'red' : 'amber'}>
                {g.verified ? 'Verified' : `${g.approved}/${g.total} approved${g.rejected ? ` · ${g.rejected} need action` : ''}`}
              </Tag>
            </td>
            <td>
              <span className="hr-rowactions" onClick={(e) => e.stopPropagation()}>
                {canDelete && (
                  <button
                    type="button"
                    className="hr-iconbtn"
                    onClick={() => doDelete(g)}
                    aria-label="Delete candidate"
                    title="Delete candidate"
                  >
                    <Icon name="Trash2" size={16} />
                  </button>
                )}
                <button
                  type="button"
                  className="hr-iconbtn"
                  onClick={() => navigate(`/hr/applications/${g.applicationId}`)}
                  aria-label="Open candidate"
                >
                  <Icon name="ChevronRight" size={17} />
                </button>
              </span>
            </td>
          </tr>
        )}
      />
    </div>
  );
}
