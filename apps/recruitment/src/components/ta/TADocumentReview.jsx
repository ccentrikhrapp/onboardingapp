import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';
import Tag from './Tag.jsx';
import Toolbar from './Toolbar.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { reviewDocument } from '../../api/documents.js';
import { docStatusMeta } from '../../utils/documentRules.js';
import {
  DOCUMENT_CATEGORIES, categoryForKey, groupByEmployer, canMarkNa, isActionRequired,
  EMPLOYER_DOC_SHORT_NAME, SHORT_STATUS_LABEL, DOCUMENT_TABLE_WIDTHS,
} from '../../utils/documentCategories.js';

const REQ_TEXT = {
  mandatory: ['Mandatory', 'var(--tag-red-fg)'],
  conditional: ['Conditional', 'var(--tag-blue-fg)'],
  optional: ['Optional', 'var(--tag-grey-fg)'],
};
const COLUMNS = ['Document', 'Requirement', 'Submission', 'Status', ''];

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
  if (!items.length) return <span style={{ width: 28, display: 'inline-block' }} />;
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

function Submission({ d }) {
  const files = (d.document_files || []).filter((f) => f.is_current);
  if (files.length) return <span className="ta-cell-sub">{files.length} file{files.length > 1 ? 's' : ''}</span>;
  if (d.cannot_provide_reason) return <span className="ta-cell-sub">Reason submitted</span>;
  const cls = d.document_requirements?.requirement_class;
  // Neutral for anything that isn't an unmet, actually-applicable mandatory
  // requirement — an unsubmitted optional or not-applicable document isn't
  // an outstanding problem, so it shouldn't read like one.
  const warn = cls === 'mandatory' && d.status === 'requested';
  return <span className="ta-cell-sub" style={warn ? { color: 'var(--tag-red-fg)' } : undefined}>Not submitted</span>;
}

function docDisplayName(d, { inEmployerGroup } = {}) {
  const req = d.document_requirements;
  if (req.key === 'employment_history') return 'Employment History';
  if (inEmployerGroup && EMPLOYER_DOC_SHORT_NAME[req.key]) return EMPLOYER_DOC_SHORT_NAME[req.key];
  return req.name;
}

/* TA's first pass, requirement by requirement. Approving passes the file — or the candidate's REASON for not
   providing it — on to HR for final sign-off. One shared table (one <colgroup>, so Document / Requirement /
   Submission / Status / Actions line up identically everywhere, including across employer groups) rather than
   a separate table per category or employer. A row's one primary action is the nav arrow to the dedicated
   review page (onOpen) — Reject / Clarify / Mark N/A live behind the ⋯ menu, also landing on that same page. */
export default function TADocumentReview({ docs, onReload, onOpen, storageKey }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  // Restores the recruiter's category/status/search choice after a trip to
  // the dedicated review page and back, instead of always resetting to
  // "All Documents" (see item 28 — preserve filter state on return).
  const saved = storageKey ? JSON.parse(sessionStorage.getItem(storageKey) || '{}') : {};
  const [tab, setTab] = useState(saved.tab || 'all');
  const [query, setQuery] = useState(saved.query || '');
  const [statusFilter, setStatusFilter] = useState(saved.statusFilter || 'all');

  useEffect(() => {
    if (storageKey) sessionStorage.setItem(storageKey, JSON.stringify({ tab, query, statusFilter }));
  }, [storageKey, tab, query, statusFilter]);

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

  const tabs = useMemo(() => [{ key: 'all', label: 'All Documents' }, ...DOCUMENT_CATEGORIES], []);

  // Fresher confirmation is a candidate-level employment condition, not a
  // conventional uploaded document — kept out of the table entirely (see
  // the note rendered above the Employment section).
  const fresherDoc = docs.find((d) => d.document_requirements?.key === 'employment_history');
  const reviewableDocs = docs.filter((d) => d.document_requirements?.key !== 'employment_history');

  const inTab = useMemo(() => {
    if (tab === 'all') return reviewableDocs;
    const cat = DOCUMENT_CATEGORIES.find((c) => c.key === tab);
    return reviewableDocs.filter((d) => cat?.reqKeys.includes(d.document_requirements?.key));
  }, [reviewableDocs, tab]);

  const statusOptions = useMemo(() => {
    const present = [...new Set(inTab.map((d) => d.status))];
    const opts = [{ value: 'action', label: 'Action Required' }];
    for (const s of present) if (SHORT_STATUS_LABEL[s]) opts.push({ value: s, label: SHORT_STATUS_LABEL[s] });
    return opts;
  }, [inTab]);

  const q = query.trim().toLowerCase();
  const rows = inTab
    .filter((d) => statusFilter === 'all' || (statusFilter === 'action' ? isActionRequired(d) : d.status === statusFilter))
    .filter((d) => {
      if (!q) return true;
      const hay = `${d.document_requirements?.name || ''} ${categoryForKey(d.document_requirements?.key)?.label || ''} ${d.employer_label || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => (a.document_requirements?.display_order || 0) - (b.document_requirements?.display_order || 0) || (a.employer_index || 0) - (b.employer_index || 0));

  // Grouping is purely presentational: category headings in the All
  // Documents view (Employment split further by employer), employer
  // headings alone in the Employment tab, nothing in any other single
  // category — the same filtered rows either way.
  const groups = useMemo(() => {
    if (tab === 'employment') return groupByEmployer(rows).map((g) => ({ heading: g.label, rows: g.rows, inEmployerGroup: true }));
    if (tab !== 'all') return [{ heading: null, rows, inEmployerGroup: false }];
    const out = [];
    for (const cat of DOCUMENT_CATEGORIES) {
      const catRows = rows.filter((d) => cat.reqKeys.includes(d.document_requirements?.key));
      if (!catRows.length) continue;
      if (cat.key === 'employment') {
        for (const g of groupByEmployer(catRows)) out.push({ heading: `Employment — ${g.label}`, rows: g.rows, inEmployerGroup: true });
      } else {
        out.push({ heading: cat.label, rows: catRows, inEmployerGroup: false });
      }
    }
    return out;
  }, [rows, tab]);

  const renderRow = (d, inEmployerGroup) => {
    const req = d.document_requirements;
    const meta = docStatusMeta(d);
    const needsReview = isActionRequired(d);
    const isBusy = busy === d.id;
    const [reqLabel, reqColor] = REQ_TEXT[req.requirement_class] || REQ_TEXT.optional;
    const menuItems = [];
    if (needsReview) menuItems.push({ label: 'Reject', icon: 'X', danger: true, onClick: () => onOpen?.(d, 'reject') });
    if (needsReview) menuItems.push({ label: 'Clarify', icon: 'RotateCcw', onClick: () => onOpen?.(d, 'reupload_required') });
    if (canMarkNa(d)) menuItems.push({ label: 'Mark not applicable', icon: 'Circle', disabled: isBusy, onClick: () => act(d, 'mark_na') });

    return (
      <tr key={d.id}>
        <td>
          <button type="button" onClick={() => onOpen?.(d)} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', color: 'var(--ta-blue)', fontWeight: 600, fontSize: 13 }}>
            {docDisplayName(d, { inEmployerGroup })}
          </button>
          {d.hr_remarks && ['revision_required', 'rejected'].includes(d.status) && (
            <div className="ta-cell-sub" style={{ marginTop: 2, color: 'var(--tag-red-fg)' }}>
              <Icon name="AlertCircle" size={11} /> {d.status === 'rejected' ? 'Rejected — see reason' : 'Clarification requested'}
            </div>
          )}
        </td>
        <td>
          {req.any_of_group ? (
            <>
              <div style={{ color: 'var(--tag-violet-fg)', fontWeight: 600, fontSize: 12.5 }}>Alternative</div>
              <div className="ta-cell-sub">PAN or Aadhaar</div>
            </>
          ) : (
            <span style={{ color: reqColor, fontWeight: 600, fontSize: 12.5 }}>{reqLabel}</span>
          )}
        </td>
        <td><Submission d={d} /></td>
        <td>
          <Tag tone={meta.tone}>{SHORT_STATUS_LABEL[d.status] || meta.label}</Tag>
        </td>
        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <span className="ta-rowactions" style={{ opacity: 1, justifyContent: 'flex-end' }}>
            <button type="button" className="ta-iconbtn" onClick={() => onOpen?.(d)} title={needsReview ? 'Review Document' : 'View Document'} aria-label={needsReview ? 'Review Document' : 'View Document'}>
              <Icon name="ArrowUpRight" size={16} />
            </button>
            <DocRowMenu items={menuItems} />
          </span>
        </td>
      </tr>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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

      {fresherDoc && (tab === 'all' || tab === 'employment') && (
        <div className="ta-note ta-note--info">
          <Icon name="Info" size={14} />
          {fresherDoc.status === 'not_applicable' ? (
            <span>Fresher — no prior employment on record.</span>
          ) : (
            <span>
              No prior employer on record.{' '}
              <button type="button" className="ta-link" disabled={busy === fresherDoc.id} onClick={() => act(fresherDoc, 'approve')}>
                Confirm fresher status
              </button>
            </span>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="ta-cell-sub">No documents in this view.</p>
      ) : (
        <div className="ta-table-card">
          <div className="ta-table-scroll">
            <table className="ta-table">
              <colgroup>{DOCUMENT_TABLE_WIDTHS.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead>
                <tr>{COLUMNS.map((c, i) => <th key={i}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <Fragment key={gi}>
                    {g.heading && (
                      <tr className="ta-doctable__group">
                        <td colSpan={COLUMNS.length}>{g.heading}</td>
                      </tr>
                    )}
                    {g.rows.map((d) => renderRow(d, g.inEmployerGroup))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
