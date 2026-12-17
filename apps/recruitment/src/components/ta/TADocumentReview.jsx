import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';
import Tag from './Tag.jsx';
import DataGrid from './DataGrid.jsx';
import Toolbar from './Toolbar.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { reviewDocument } from '../../api/documents.js';
import { docStatusMeta, requiredSlots, slotLabel, currentFilesBySlot } from '../../utils/documentRules.js';
import { DOCUMENT_CATEGORIES, categoryForKey, groupByEmployer, canMarkNa, isActionRequired } from '../../utils/documentCategories.js';

const CLASS_TAG = { mandatory: ['Mandatory', 'red'], conditional: ['Conditional', 'blue'], optional: ['Optional', 'grey'] };
const STATUS_LABEL = {
  requested: 'Not Provided', uploaded: 'Pending Review', under_verification: 'With HR',
  cannot_provide: 'Reason Submitted', verified: 'Approved', reason_approved: 'Approved with Reason',
  na_accepted: 'Not Required', rejected: 'Rejected', revision_required: 'Clarification Required', not_applicable: 'Not Applicable',
};
const COLUMNS = [
  { key: 'doc', label: 'Document' },
  { key: 'req', label: 'Requirement' },
  { key: 'files', label: 'Submitted Files' },
  { key: 'status', label: 'Status' },
  { key: 'actions', label: '' },
];

/* Compact "⋯" menu for whatever isn't the row's one primary action. */
function DocRowMenu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!items.length) return null;
  return (
    <span className="ta-rowmenu" ref={ref}>
      <button type="button" className="ta-rowmenu__btn" aria-haspopup="menu" aria-expanded={open} title="More actions" onClick={() => setOpen((v) => !v)}>
        <Icon name="MoreHorizontal" size={15} />
      </button>
      {open && (
        <span className="ta-rowmenu__panel" role="menu">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={`ta-rowmenu__item${it.danger ? ' is-danger' : ''}`} disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}>
              <Icon name={it.icon} size={14} /> {it.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function FilesCell({ d, req, onView }) {
  const slots = requiredSlots(req);
  const bySlot = currentFilesBySlot(req, d.document_files || []);
  const files = (d.document_files || []).filter((f) => f.is_current);
  if (!files.length) return <span className="ta-cell-sub">Not submitted</span>;
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {slots.length
        ? slots.map((s) => bySlot[s] && (
          <button key={s} type="button" className="ta-btn ta-btn--ghost ta-btn--sm" onClick={() => onView(d, bySlot[s], slotLabel(req, s))}>
            <Icon name="Eye" size={12} /> {slotLabel(req, s)}
          </button>
        ))
        : files.length === 1
          ? <button type="button" className="ta-btn ta-btn--ghost ta-btn--sm" onClick={() => onView(d, files[0], files[0].file_name)}><Icon name="Eye" size={12} /> View Document</button>
          : <button type="button" className="ta-btn ta-btn--ghost ta-btn--sm" onClick={() => onView(d, files[0], files[0].file_name)}><Icon name="Eye" size={12} /> View Files ({files.length})</button>}
    </div>
  );
}

/* TA's first pass, requirement by requirement. Approving passes the file — or the candidate's REASON for not
   providing it — on to HR for final sign-off. Verification is complete when every APPLICABLE mandatory /
   conditional requirement is resolved; optional and not-applicable ones never block, and PAN / Aadhaar is one
   requirement satisfied by either. This is a verification workspace, not a dashboard: no tiles, no banners —
   a compact table per category, one primary action a row, everything else behind the ⋯ menu or the dedicated
   full-page review (onOpen). */
export default function TADocumentReview({ docs, onReload, onView, onOpen }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [tab, setTab] = useState('action');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const act = async (d, action) => {
    setBusy(d.id);
    try {
      const res = await reviewDocument(d.id, action);
      toast.success(action === 'approve'
        ? (res.status === 'under_verification' ? 'Approved — sent to HR for final sign-off.' : 'Confirmed.')
        : 'Marked not applicable.');
      onReload();
    } catch (e) {
      toast.error(e.message || 'Could not save that decision.');
    } finally { setBusy(null); }
  };

  const tabs = useMemo(() => [
    { key: 'action', label: 'Action Required' },
    { key: 'all', label: 'All Documents' },
    ...DOCUMENT_CATEGORIES,
  ], []);

  const inTab = useMemo(() => {
    if (tab === 'action') return docs.filter((d) => isActionRequired(d));
    if (tab === 'all') return docs;
    const cat = DOCUMENT_CATEGORIES.find((c) => c.key === tab);
    return docs.filter((d) => cat?.reqKeys.includes(d.document_requirements?.key));
  }, [docs, tab]);

  const statusOptions = useMemo(() => {
    const present = [...new Set(inTab.map((d) => d.status))];
    return present.map((s) => ({ value: s, label: STATUS_LABEL[s] || s }));
  }, [inTab]);

  const q = query.trim().toLowerCase();
  const rows = inTab
    .filter((d) => statusFilter === 'all' || d.status === statusFilter)
    .filter((d) => !q || `${d.document_requirements?.name || ''} ${d.employer_label || ''}`.toLowerCase().includes(q))
    .sort((a, b) => (a.document_requirements?.display_order || 0) - (b.document_requirements?.display_order || 0) || (a.employer_index || 0) - (b.employer_index || 0));

  const renderActions = (d) => {
    const req = d.document_requirements;
    const isBusy = busy === d.id;
    const needsReview = isActionRequired(d);
    const menuItems = [];
    if (needsReview) menuItems.push({ label: 'Reject', icon: 'X', danger: true, onClick: () => onOpen?.(d, 'reject') });
    if (needsReview) menuItems.push({ label: 'Clarify', icon: 'RotateCcw', onClick: () => onOpen?.(d, 'reupload_required') });
    if (canMarkNa(d)) menuItems.push({ label: 'Mark not applicable', icon: 'Circle', disabled: isBusy, onClick: () => act(d, 'mark_na') });
    return (
      <span className="ta-rowactions" style={{ opacity: 1, justifyContent: 'flex-end' }}>
        {needsReview && (
          <button type="button" className="ta-btn ta-btn--primary ta-btn--sm" disabled={isBusy} onClick={() => onOpen?.(d)}>
            <Icon name="Eye" size={13} /> Review
          </button>
        )}
        <DocRowMenu items={menuItems} />
      </span>
    );
  };

  const renderRow = (d, { hideEmployer } = {}) => {
    const req = d.document_requirements;
    const meta = docStatusMeta(d);
    const [cl, tone] = CLASS_TAG[req.requirement_class] || CLASS_TAG.optional;
    // The one row with neither a company nor a file requirement — "no prior
    // employer" confirmation — gets its own simple approve action instead
    // of the usual Review/Reject/Clarify set, since there's nothing to review.
    if (req.key === 'employment_history' && d.status === 'not_applicable') {
      return (
        <tr key={d.id}>
          <td className="ta-cell-strong">Employment History</td>
          <td><Tag tone="grey">N/A</Tag></td>
          <td className="ta-cell-sub">Fresher — no prior employer</td>
          <td><Tag tone="grey">Not Applicable</Tag></td>
          <td />
        </tr>
      );
    }
    if (req.key === 'employment_history') {
      return (
        <tr key={d.id}>
          <td className="ta-cell-strong">Employment History</td>
          <td><Tag tone="grey">—</Tag></td>
          <td className="ta-cell-sub">—</td>
          <td><Tag tone={meta.tone}>{meta.label}</Tag></td>
          <td style={{ textAlign: 'right' }}>
            <button type="button" className="ta-btn ta-btn--primary ta-btn--sm" disabled={busy === d.id} onClick={() => act(d, 'approve')}>Confirm fresher status</button>
          </td>
        </tr>
      );
    }
    return (
      <tr key={d.id}>
        <td>
          <div className="ta-cell-strong">{req.name}{!hideEmployer && d.employer_label ? ` — ${d.employer_label}` : ''}</div>
          {(d.cannot_provide_reason || (d.hr_remarks && ['revision_required', 'rejected'].includes(d.status))) && (
            <div className="ta-cell-sub" style={{ marginTop: 2 }}>
              {d.cannot_provide_reason && <>{d.na_reason ? 'Not applicable — ' : 'Cannot provide — '}reason: {d.cannot_provide_reason}</>}
              {d.hr_remarks && ['revision_required', 'rejected'].includes(d.status) && (
                <span style={{ color: 'var(--tag-red-fg)' }}>{d.cannot_provide_reason ? ' · ' : ''}Sent back: {d.hr_remarks}</span>
              )}
            </div>
          )}
        </td>
        <td>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Tag tone={tone}>{cl}</Tag>{req.any_of_group && <Tag tone="grey">PAN or Aadhaar</Tag>}
          </span>
        </td>
        <td><FilesCell d={d} req={req} onView={onView} /></td>
        <td>
          <Tag tone={meta.tone}>{meta.label}</Tag>
          {d.status === 'under_verification' && <div className="ta-cell-sub" style={{ marginTop: 2 }}>With HR</div>}
        </td>
        <td style={{ textAlign: 'right' }}>{renderActions(d)}</td>
      </tr>
    );
  };

  const employmentCat = tab === 'employment' || tab === 'all';
  const employmentRows = rows.filter((d) => categoryForKey(d.document_requirements?.key)?.key === 'employment');
  const nonEmploymentRows = rows.filter((d) => categoryForKey(d.document_requirements?.key)?.key !== 'employment');
  const employerGroups = employmentCat ? groupByEmployer(employmentRows.filter((d) => d.document_requirements?.key !== 'employment_history')) : [];
  const fresherRow = employmentRows.find((d) => d.document_requirements?.key === 'employment_history');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="ta-tabs" style={{ marginBottom: 0 }}>
        {tabs.map((t) => (
          <button key={t.key} type="button" className={`ta-tabs__tab${tab === t.key ? ' active' : ''}`} onClick={() => { setTab(t.key); setStatusFilter('all'); }}>
            {t.label}
          </button>
        ))}
      </div>

      <Toolbar
        search={{ value: query, onChange: setQuery, placeholder: 'Search documents…' }}
        filters={[{ label: 'Status', value: statusFilter, onChange: setStatusFilter, options: statusOptions }]}
      />

      {rows.length === 0 ? (
        <p className="ta-cell-sub">{tab === 'action' ? 'Nothing needs your attention right now.' : 'No documents in this view.'}</p>
      ) : employmentCat && employerGroups.length > 0 ? (
        <>
          {nonEmploymentRows.length > 0 && (
            <DataGrid columns={COLUMNS} rows={nonEmploymentRows} renderRow={(d) => renderRow(d)} />
          )}
          {employerGroups.map((g, i) => (
            <div key={i}>
              <h4 className="ta-card__title" style={{ margin: '0 0 6px', fontSize: 13 }}>{g.label || `Employer ${i + 1}`}</h4>
              <DataGrid columns={COLUMNS} rows={g.rows} renderRow={(d) => renderRow(d, { hideEmployer: true })} />
            </div>
          ))}
          {fresherRow && <DataGrid columns={COLUMNS} rows={[fresherRow]} renderRow={(d) => renderRow(d)} />}
        </>
      ) : (
        <DataGrid columns={COLUMNS} rows={rows} renderRow={(d) => renderRow(d)} />
      )}
    </div>
  );
}
