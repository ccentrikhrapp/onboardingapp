import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import DataGrid from '../../components/ta/DataGrid.jsx';
import Toolbar from '../../components/ta/Toolbar.jsx';
import Tag from '../../components/ta/Tag.jsx';
import Button from '../../components/ta/Button.jsx';
import RowMenu from '../../components/ta/RowMenu.jsx';
import PipelineFormModal from '../../components/ta/PipelineFormModal.jsx';
import MoveToJobModal from '../../components/ta/MoveToJobModal.jsx';
import { useCollectionView } from '../../hooks/useCollectionView.js';
import { useToast } from '../../context/ToastContext.jsx';
import { listPipelineCandidates, setPipelineArchived, deletePipelineCandidates } from '../../api/pipeline.js';
import { useApp } from '../../context/AppContext.jsx';
import { pipelineStatus, PIPELINE_STATUS_TONE } from '../../utils/pipelineForm.js';
import { SkeletonBlock } from '../../components/common/States.jsx';

// Relevant Exp., Current/Expected CTC, Notice, Location, offer-in-hand,
// hiring location, expected availability, added-by and activity history all
// live on the dedicated Pipeline Details page (PipelineDetailsPage) that the
// row's navigation arrow opens — this table only needs what fits without
// horizontal scrolling.
const COLUMNS = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'code', label: 'Pipeline ID', sortable: true },
  { key: 'position', label: 'Applied Job / Position', sortable: true },
  { key: 'totalExp', label: 'Total Exp.', sortable: true },
  { key: 'statusLabel', label: 'Status', sortable: true },
  { key: 'actions', label: '' },
];

const STATUS_OPTIONS = ['Active', 'Reminder Due', 'Moved to Job Candidate', 'Archived'];

/* Pipeline Candidates — the future-hiring pool. Click a row (or its
   navigation arrow) to open the dedicated Pipeline Details page;
   "Move to Job Candidate" hands a candidate to the normal Job Candidates
   workflow for a chosen job. */
export default function PipelineCandidatesPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { role, taCanDelete } = useApp();
  // Was Super Admin only; TA Head gets the same admin-tier delete rights as
  // jobs/candidates already have, and a plain TA may delete pipeline
  // candidates once a TA Head/Super Admin turns that on in Settings — RLS
  // (pipeline_candidates_delete_ta_scoped) already restricts a plain TA's
  // delete to candidates THEY created, and pipeline_can_see means a plain
  // TA only ever sees their own candidates in this list anyway.
  const canDeletePipeline = role === 'admin' || role === 'admin_ta' || (role === 'ta' && taCanDelete);
  const [picked, setPicked] = useState([]);
  const [rows, setRows] = useState(null);
  const [editing, setEditing] = useState(null); // candidate | 'new'
  const [moving, setMoving] = useState(null);

  const load = () =>
    listPipelineCandidates()
      .then((list) => setRows(list.map((c) => ({
        ...c, statusLabel: pipelineStatus(c), offerLabel: c.offerInHand ? 'Yes' : 'No',
      }))))
      .catch(() => { setRows([]); toast.error('Could not load pipeline candidates.'); });
  const removeSelected = async () => {
    const ids = [...picked];
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} pipeline candidate${ids.length === 1 ? '' : 's'}? Their notes and history are deleted too. This can't be undone.`)) return;
    try {
      await deletePipelineCandidates(ids);
      toast.success(`${ids.length} candidate${ids.length === 1 ? '' : 's'} deleted.`);
      setPicked([]);
      load();
    } catch (e) {
      toast.error(e.message || 'Could not delete the selected candidates.');
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const all = rows || [];
  const view = useCollectionView(all, {
    searchFields: ['name', 'email', 'phone', 'position', 'organisation', 'code'],
    pageSize: 25,
    // Pipeline ID ascending by default — stable, same as Job Candidates.
    // Click "Experience" to sort highest-to-lowest (or again for the reverse).
    initialSort: { key: 'code', dir: 'asc' },
    // A candidate successfully converted to a Job Candidate is done being a
    // Pipeline Candidate — like Archived, they're hidden from the active
    // pool by default (the talent pool, not a duplicate listing of people
    // already past it) until the Status filter explicitly asks for them.
    initialFilters: { statusLabel: (r) => r.statusLabel !== 'Archived' && r.statusLabel !== 'Moved to Job Candidate' },
  });

  const activeStatus = typeof view.filters.statusLabel === 'string' ? view.filters.statusLabel : 'all';
  const activeOffer = typeof view.filters.offerLabel === 'string' ? view.filters.offerLabel : 'all';
  const activeHiring = typeof view.filters.hiringLocation === 'string' ? view.filters.hiringLocation : 'all';
  const setStatus = (v) => view.setFilter('statusLabel', v === 'all' ? (r) => r.statusLabel !== 'Archived' && r.statusLabel !== 'Moved to Job Candidate' : v);
  const hiringOptions = useMemo(
    () => [...new Set(all.map((r) => r.hiringLocation))].sort().map((l) => ({ value: l, label: l })),
    [all]
  );
  const hasFilters = activeStatus !== 'all' || activeOffer !== 'all' || activeHiring !== 'all' || !!view.query;
  const clearAll = () => {
    view.setQuery('');
    setStatus('all');
    view.setFilter('offerLabel', 'all');
    view.setFilter('hiringLocation', 'all');
  };

  const toggleArchive = async (c) => {
    const archive = c.status !== 'archived';
    try {
      await setPipelineArchived(c.id, archive);
      toast.success(archive ? 'Candidate archived.' : 'Candidate restored to the pipeline.');
      load();
    } catch (err) {
      toast.error(err.message || 'Could not update this candidate.');
    }
  };

  return (
    <>
      <TAHeader title="Pipeline Candidates" subtitle="Candidates worth keeping warm for future openings — track notes, follow-ups and availability, then move them to a job." />

      <Toolbar
        search={{ value: view.query, onChange: view.setQuery, placeholder: 'Search name, email, phone, position…' }}
        filters={[
          { label: 'Status', value: activeStatus, onChange: setStatus, options: STATUS_OPTIONS.map((s) => ({ value: s, label: s })) },
          { label: 'Offer in Hand', value: activeOffer, onChange: (v) => view.setFilter('offerLabel', v), options: [{ value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }] },
          { label: 'Hiring Location', value: activeHiring, onChange: (v) => view.setFilter('hiringLocation', v), options: hiringOptions },
        ]}
        onClearAll={hasFilters ? clearAll : undefined}
        action={(
          <span style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" icon="UploadCloud" onClick={() => navigate('/ta/pipeline/bulk-upload')}>Bulk Upload</Button>
            <Button icon="UserPlus" onClick={() => setEditing('new')}>Add Candidate</Button>
          </span>
        )}
        selection={canDeletePipeline && picked.length > 0 ? {
          count: picked.length,
          label: `${picked.length} selected`,
          children: (
            <>
              <Button variant="danger" icon="Trash2" onClick={removeSelected}>Delete selected</Button>
              <Button variant="ghost" onClick={() => setPicked([])}>Clear selection</Button>
            </>
          ),
        } : undefined}
        pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
      />

      {rows === null ? (
        <div style={{ padding: 24 }}><SkeletonBlock lines={3} /></div>
      ) : (
        <DataGrid
          columns={canDeletePipeline ? [{ key: '_pick', label: (
            <input type="checkbox" aria-label="Select all on this page"
              checked={view.rows.length > 0 && view.rows.every((r) => picked.includes(r.id))}
              onChange={(e) => setPicked(e.target.checked ? [...new Set([...picked, ...view.rows.map((r) => r.id)])] : picked.filter((id) => !view.rows.some((r) => r.id === id)))} />
          ) }, ...COLUMNS] : COLUMNS}
          rows={view.rows}
          sort={view.sort}
          onSort={view.onSort}
          pager={{ page: view.page, pageSize: view.pageSize, total: view.total, onPage: view.setPage }}
          empty={{ icon: 'Users', title: 'No pipeline candidates', message: all.length ? 'Try changing the filters or search.' : 'Add candidates you want to keep in touch with for future openings.' }}
          renderRow={(r) => (
            <tr key={r.id} onClick={() => navigate(`/ta/pipeline/${r.id}`)} style={{ cursor: 'pointer' }}>
              {canDeletePipeline && (
                <td onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.id)}
                    onChange={() => setPicked((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))} />
                </td>
              )}
              <td>
                <span className="ta-cell-cand__name">{r.name}</span>
              </td>
              <td><Tag tone="grey">{r.code}</Tag></td>
              <td>
                <span className="ta-cell-strong">{r.position}</span><br />
                <span className="ta-cell-sub">{r.organisation}</span>
              </td>
              <td className="ta-cell-mute">{r.totalExp} yrs</td>
              <td><Tag tone={PIPELINE_STATUS_TONE[r.statusLabel]}>{r.statusLabel}</Tag></td>
              <td>
                <span className="ta-rowactions" onClick={(e) => e.stopPropagation()}>
                  <RowMenu items={[
                    ...(r.status !== 'moved' ? [{ label: 'Edit', icon: 'Pencil', onClick: () => setEditing(r) }] : []),
                    ...(r.status === 'active' ? [{ label: 'Move to Job Candidate', icon: 'ArrowRightLeft', onClick: () => setMoving(r) }] : []),
                    ...(r.status !== 'moved' ? [{
                      label: r.status === 'archived' ? 'Restore' : 'Archive',
                      icon: r.status === 'archived' ? 'ArchiveRestore' : 'Archive',
                      onClick: () => toggleArchive(r),
                    }] : []),
                  ]} />
                  <button
                    className="ta-iconbtn" onClick={() => navigate(`/ta/pipeline/${r.id}`)}
                    aria-label={`View ${r.name}`} title="View Pipeline Details"
                  >
                    <Icon name="ArrowUpRight" size={17} />
                  </button>
                </span>
              </td>
            </tr>
          )}
        />
      )}

      {editing && (
        <PipelineFormModal
          open
          candidate={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {moving && (
        <MoveToJobModal
          open
          candidate={moving}
          onClose={() => { setMoving(null); load(); }}
          onMoved={load}
        />
      )}
    </>
  );
}
