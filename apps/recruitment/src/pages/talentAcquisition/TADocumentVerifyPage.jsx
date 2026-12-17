import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Tag from '../../components/ta/Tag.jsx';
import Button from '../../components/ta/Button.jsx';
import { Field, Textarea } from '../../components/ta/Field.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getApplication } from '../../api/applications.js';
import { applicationFromDb } from '../../api/mappers.js';
import { listApplicationDocuments, documentFileUrl, reviewDocument } from '../../api/documents.js';
import { docStatusMeta, requiredSlots, slotLabel } from '../../utils/documentRules.js';
import { DOCUMENT_CATEGORIES, categoryForKey, canMarkNa, isActionRequired, SHORT_STATUS_LABEL } from '../../utils/documentCategories.js';
import { formatDateTime } from '../../utils/format.js';
import { SkeletonPage } from '../../components/common/States.jsx';

const ACTIONS = [
  { value: 'approve', label: 'Approve', needsRemark: false },
  { value: 'reupload_required', label: 'Request Clarification', needsRemark: true },
  { value: 'reject', label: 'Reject', needsRemark: true },
  { value: 'mark_na', label: 'Mark Not Applicable', needsRemark: false },
];
const isImage = (name = '') => /\.(png|jpe?g|gif|webp)$/i.test(name);
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/* Dedicated, document-first verification page. The file itself is the
   primary surface — no permanent left checklist (an on-demand selector in
   the header covers that) and no permanent right metadata card (folded
   into a compact header line) competing with it for width. Same
   verify-application-document endpoint every path already used — no new
   statuses, no new permissions, nothing on the backend changed. */
export default function TADocumentVerifyPage() {
  const { candidateId, documentId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [app, setApp] = useState(null);
  const [docs, setDocs] = useState([]);
  const [fileIdx, setFileIdx] = useState(0);
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState('approve');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  const load = async (keepFileIdx = false) => {
    if (!keepFileIdx) setLoading(true);
    try {
      const [a, d] = await Promise.all([getApplication(candidateId), listApplicationDocuments(candidateId)]);
      setApp(applicationFromDb(a));
      setDocs(d || []);
    } catch (e) {
      toast.error(e.message || 'Could not load this document.');
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); setFileIdx(0); setZoom(1); /* eslint-disable-next-line */ }, [candidateId, documentId]);

  const doc = docs.find((d) => d.id === documentId) || null;
  const req = doc?.document_requirements || {};
  const slots = doc ? requiredSlots(req) : [];
  const files = (doc?.document_files || []).filter((f) => f.is_current);

  const availableActions = doc
    ? ACTIONS.filter((a) => (a.value === 'mark_na' ? canMarkNa(doc) : ['uploaded', 'cannot_provide'].includes(doc.status)))
    : [];

  // The table's ⋯ menu (Reject / Clarify) deep-links here with ?action= so
  // the decision already chosen there is pre-selected instead of resetting
  // to Approve.
  useEffect(() => {
    if (!doc) return;
    const preset = searchParams.get('action');
    const valid = availableActions.find((a) => a.value === preset);
    setAction(valid ? valid.value : (availableActions[0]?.value || 'approve'));
    setRemarks('');
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, doc?.status]);

  const current = files[fileIdx] || null;
  useEffect(() => {
    setUrl(null);
    if (!current) return;
    documentFileUrl(current.storage_path).then(setUrl).catch(() => toast.error('Could not open this file.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.storage_path]);

  // The reviewable checklist, in the same order as the main table — used
  // for the selector and Previous/Next (the employment_history "fresher"
  // confirmation isn't a conventional document and has its own flow on the
  // main page, so it's excluded here).
  const ordered = useMemo(
    () => docs.filter((d) => d.document_requirements?.key !== 'employment_history')
      .sort((a, b) => (a.document_requirements?.display_order || 0) - (b.document_requirements?.display_order || 0) || (a.employer_index || 0) - (b.employer_index || 0)),
    [docs]
  );
  const pos = ordered.findIndex((d) => d.id === documentId);
  const prevDoc = pos > 0 ? ordered[pos - 1] : null;
  const nextDoc = pos >= 0 && pos < ordered.length - 1 ? ordered[pos + 1] : null;
  const nextPendingDoc = ordered.slice(pos + 1).find((d) => isActionRequired(d)) || ordered.slice(0, pos).find((d) => isActionRequired(d)) || null;

  const grouped = useMemo(() => {
    const out = [];
    for (const cat of DOCUMENT_CATEGORIES) {
      const rows = ordered.filter((d) => cat.reqKeys.includes(d.document_requirements?.key));
      if (rows.length) out.push([cat.label, rows]);
    }
    return out;
  }, [ordered]);

  const back = () => navigate(`/ta/candidates/${candidateId}/stage/documents`);
  const openDoc = (id) => { navigate(`/ta/candidates/${candidateId}/documents/${id}/verify`); setPickerOpen(false); };

  if (loading) return <div className="ta-page"><SkeletonPage /></div>;
  if (!doc) return (
    <div className="ta-page">
      <button className="ta-link" onClick={back}><Icon name="ArrowLeft" size={14} /> Back to Documents</button>
      <p className="ta-cell-sub" style={{ marginTop: 10 }}>This document isn't on this application.</p>
    </div>
  );

  const meta = docStatusMeta(doc);
  const reviewable = availableActions.length > 0;
  const chosen = availableActions.find((a) => a.value === action) || null;
  const canSubmit = !!chosen && !busy && (!chosen.needsRemark || remarks.trim().length > 0);
  const category = categoryForKey(req.key);

  const submit = async () => {
    if (!chosen) return;
    setErr(''); setBusy(true);
    try {
      await reviewDocument(doc.id, chosen.value, chosen.needsRemark ? remarks.trim() : undefined);
      toast.success(
        chosen.value === 'approve' ? 'Approved — sent to HR for final sign-off.'
          : chosen.value === 'reject' ? 'Document rejected.'
            : chosen.value === 'mark_na' ? 'Marked not applicable.'
              : 'Sent back to the candidate for correction.'
      );
      await load(true);
      setRemarks('');
    } catch (e) {
      setErr(e.message || 'Could not save that decision.');
    } finally { setBusy(false); }
  };

  const zoomIdx = ZOOM_STEPS.indexOf(zoom);
  const zoomOut = () => setZoom(ZOOM_STEPS[Math.max(0, zoomIdx - 1)]);
  const zoomIn = () => setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, zoomIdx + 1)]);

  return (
    <>
      <TAHeader title="Document Verification" subtitle={app ? `${app.candidateName || 'Candidate'} · ${app.code} · ${app.jobTitle}` : ''} />

      <div className="tadv-topbar">
        <button className="ta-link" onClick={back}><Icon name="ArrowLeft" size={14} /> Back to Documents</button>

        <div className="tadv-selector">
          <select
            className="ta-input ta-input--select" value={documentId}
            onChange={(e) => openDoc(e.target.value)}
            aria-label="Switch document"
          >
            {grouped.map(([label, rows]) => (
              <optgroup key={label} label={label}>
                {rows.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.document_requirements?.name}{d.employer_label ? ` — ${d.employer_label}` : ''} ({SHORT_STATUS_LABEL[d.status] || d.status})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="ta-iconbtn" disabled={!prevDoc} title="Previous document" onClick={() => prevDoc && openDoc(prevDoc.id)}><Icon name="ChevronLeft" size={16} /></button>
          <button type="button" className="ta-iconbtn" disabled={!nextDoc} title="Next document" onClick={() => nextDoc && openDoc(nextDoc.id)}><Icon name="ChevronRight" size={16} /></button>
          {nextPendingDoc && (
            <Button variant="ghost" onClick={() => openDoc(nextPendingDoc.id)}>Next Pending <Icon name="ArrowRight" size={13} /></Button>
          )}
        </div>
      </div>

      <div className="tadv-context">
        <span className="ta-cell-strong">{category?.label ? `${category.label} / ` : ''}{req.name}</span>
        {doc.employer_label && <span className="ta-cell-sub"> · {doc.employer_label}</span>}
        <span className="ta-cell-sub"> · Uploaded {current ? formatDateTime(current.uploaded_at) : formatDateTime(doc.updated_at)}</span>
        <Tag tone={meta.tone}>{SHORT_STATUS_LABEL[doc.status] || meta.label}</Tag>
      </div>

      <div className={`tadv-preview-wrap${fullscreen ? ' is-fullscreen' : ''}`}>
        <div className="tadv-preview-toolbar">
          {files.length > 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {files.map((f, i) => (
                <button key={f.id || i} type="button" className={`ta-btn ta-btn--sm${i === fileIdx ? '' : ' ta-btn--ghost'}`} onClick={() => setFileIdx(i)}>
                  {slots.length ? slotLabel(req, f.slot || slots[i]) : (files.length > 1 ? `File ${i + 1} of ${files.length}` : (f.file_name || 'File'))}
                </button>
              ))}
            </div>
          )}
          <div style={{ flex: 1 }} />
          {current && isImage(current.file_name) && (
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <button type="button" className="ta-iconbtn" title="Zoom out" disabled={zoomIdx <= 0} onClick={zoomOut}><Icon name="ZoomOut" size={16} /></button>
              <span className="ta-cell-sub" style={{ minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button type="button" className="ta-iconbtn" title="Zoom in" disabled={zoomIdx >= ZOOM_STEPS.length - 1} onClick={zoomIn}><Icon name="ZoomIn" size={16} /></button>
              <button type="button" className="ta-iconbtn" title="Reset zoom" onClick={() => setZoom(1)}><Icon name="RotateCcw" size={14} /></button>
            </div>
          )}
          {url && (
            <>
              <a className="ta-iconbtn" href={url} target="_blank" rel="noopener noreferrer" title="Open in a new tab"><Icon name="ArrowUpRight" size={15} /></a>
              <button type="button" className="ta-iconbtn" title={fullscreen ? 'Exit fullscreen' : 'Fullscreen preview'} onClick={() => setFullscreen((v) => !v)}>
                <Icon name={fullscreen ? 'Minimize' : 'Maximize'} size={15} />
              </button>
            </>
          )}
        </div>

        <div className="tadv-preview-area">
          {!current ? (
            doc.cannot_provide_reason ? (
              <div className="tadv-reason">
                <Icon name="AlertTriangle" size={22} />
                <h3 style={{ margin: '10px 0 4px' }}>No file was submitted for this document</h3>
                <p className="ta-cell-sub">The candidate gave a reason instead — see the explanation below.</p>
              </div>
            ) : (
              <p className="ta-cell-sub">No file uploaded for this requirement.</p>
            )
          ) : !url ? (
            <div className="ta-cell-sub">Loading file…</div>
          ) : isImage(current.file_name) ? (
            <div className="tadv-preview">
              <img src={url} alt={current.file_name || 'Document'} style={{ transform: `scale(${zoom})` }} />
            </div>
          ) : (
            <iframe className="tadv-preview-frame" src={url} title={current.file_name || 'Document'} />
          )}
        </div>
      </div>

      <div className="tadv-actionbar">
        {doc.cannot_provide_reason && (
          <div className="ta-note ta-note--warn" style={{ marginBottom: 10 }}>
            <Icon name="AlertTriangle" size={14} /> <span><strong>Candidate's reason:</strong> {doc.cannot_provide_reason}</span>
          </div>
        )}
        {doc.hr_remarks && ['revision_required', 'rejected'].includes(doc.status) && (
          <div className="ta-cell-sub" style={{ marginBottom: 10 }}>
            {doc.status === 'rejected' ? 'Rejection reason' : 'Sent back to candidate'}: {doc.hr_remarks}
          </div>
        )}

        {!reviewable ? (
          doc.status === 'under_verification' ? (
            <p className="ta-cell-sub">Approved — already passed on to HR for final sign-off.</p>
          ) : ['verified', 'reason_approved'].includes(doc.status) ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="CheckCircle2" size={15} style={{ color: 'var(--tag-green-fg)' }} />
              <span className="ta-cell-sub">{SHORT_STATUS_LABEL[doc.status]}.</span>
            </div>
          ) : ['not_applicable', 'na_accepted'].includes(doc.status) ? (
            <p className="ta-cell-sub">{SHORT_STATUS_LABEL[doc.status]}{doc.na_reason ? ` — ${doc.na_reason}` : ''}. No action needed.</p>
          ) : (
            <p className="ta-cell-sub">Waiting on the candidate to submit this document — nothing to review yet.</p>
          )
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {availableActions.map((a) => (
                <button
                  key={a.value} type="button"
                  className={`ta-btn ta-btn--sm${action === a.value ? (a.value === 'reject' ? ' ta-btn--danger' : ' ta-btn--primary') : ' ta-btn--ghost'}`}
                  onClick={() => { setAction(a.value); setErr(''); }}
                >
                  {a.label}
                </button>
              ))}
            </div>
            {chosen?.needsRemark && (
              <div style={{ minWidth: 260, flex: 1 }}>
                <Field label={action === 'reject' ? 'Reason for rejection' : 'What should the candidate correct?'} required hint="The candidate sees this exact text.">
                  <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </Field>
              </div>
            )}
            <Button onClick={submit} disabled={!canSubmit}>{busy ? 'Saving…' : `Submit: ${chosen?.label || ''}`}</Button>
          </div>
        )}
        {err && <div className="ta-field__error" style={{ marginTop: 8 }}><Icon name="AlertCircle" size={12} /> {err}</div>}
      </div>
    </>
  );
}
