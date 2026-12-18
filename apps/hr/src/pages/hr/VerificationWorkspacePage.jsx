import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import HRHeader from '../../components/kit/HRHeader.jsx';
import Card from '../../components/kit/Card.jsx';
import Tag from '../../components/kit/Tag.jsx';
import Button from '../../components/kit/Button.jsx';
import DataGrid from '../../components/kit/DataGrid.jsx';
import Toolbar from '../../components/kit/Toolbar.jsx';
import HRStageNav from '../../components/navigation/HRStageNav.jsx';
import { Modal } from '../../components/common/Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLES } from '../../constants/roles.js';
import { listVerificationsForApplication, getVerificationDocumentUrl, deletePreOfferCandidate } from '../../api/verification.js';
import { verifyDocument } from '../../api/verify.js';
import { getOnboardingCaseByApplicationId, getEmployeeForCase } from '../../api/onboarding.js';
import { SkeletonBlock } from '../../components/kit/Skeleton.jsx';
import { DOCUMENT_CATEGORIES, categoryForKey } from '../../utils/documentCategories.js';

const STATUS_META = {
  pending: { label: 'Pending', tone: 'grey' },
  under_review: { label: 'Under review', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
  reupload_required: { label: 'Correction required', tone: 'amber' },
};
const CLASS_TAG = { mandatory: ['Mandatory', 'red'], conditional: ['Conditional', 'blue'], optional: ['Optional', 'grey'] };
const ACTIONABLE_STATUSES = ['pending', 'under_review'];
const COLUMNS = [
  { key: 'doc', label: 'Document' },
  { key: 'req', label: 'Requirement' },
  { key: 'status', label: 'Status' },
  { key: 'actions', label: '' },
];

/* Inline reason box for Reject / Request correction — both require remarks. */
function ReasonBox({ label, onSubmit, onCancel }) {
  const [text, setText] = useState('');
  return (
    <div className="cx-docreason">
      <textarea
        className="cx-docreason__input"
        rows={2}
        placeholder={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="cx-docreason__btns">
        <button className="hr-btn hr-btn--sm" onClick={() => onSubmit(text.trim())} disabled={!text.trim()}>Submit</button>
        <button className="hr-btn hr-btn--ghost hr-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/* The focused per-document review surface — everything that used to live
   inline in each `.hr-docrow` card (view / approve / reject / request
   correction, with the reason box for the latter two), now opened from the
   table's one primary "Review" action per row, mirroring TA's
   table-plus-dedicated-review pattern without the structural cost of a
   separate route. */
function ReviewModal({ doc, busy, onClose, onView, onAct }) {
  const [reasonAction, setReasonAction] = useState(null); // 'reject' | 'reupload_required'
  if (!doc) return null;
  const meta = STATUS_META[doc.status] || STATUS_META.pending;
  const canAct = ACTIONABLE_STATUSES.includes(doc.status);

  return (
    <Modal open={!!doc} onClose={onClose} title={doc.requirement_name}>
      <div className="hr-stack">
        <div>
          <Tag tone={meta.tone}>{meta.label}</Tag>
        </div>
        <div className="hr-cell-sub">
          {doc.kind === 'document' ? `Version ${doc.version}` : doc.kind === 'na' ? 'Candidate says: not applicable' : 'Candidate cannot provide this'}
        </div>
        {doc.kind !== 'document' && doc.reason && <div className="hr-cell-sub"><strong>Reason:</strong> {doc.reason}</div>}
        {doc.hr_remarks && doc.status !== 'approved' && (
          <div className="hr-cell-sub" style={{ color: 'var(--tag-amber-fg)' }}>Your note: {doc.hr_remarks}</div>
        )}

        {reasonAction ? (
          <ReasonBox
            label={reasonAction === 'reject' ? 'Why is this document rejected?' : 'What needs to be corrected?'}
            onSubmit={(text) => { onAct(doc, reasonAction, text); setReasonAction(null); }}
            onCancel={() => setReasonAction(null)}
          />
        ) : (
          <div className="hr-rowactions" style={{ opacity: 1, justifyContent: 'flex-start' }}>
            {doc.kind === 'document' && <Button variant="ghost" icon="Eye" onClick={() => onView(doc)}>View</Button>}
            {canAct && (
              <>
                <Button variant="ghost" icon="Check" disabled={busy === doc.id} onClick={() => onAct(doc, 'approve')}>
                  {doc.kind === 'document' ? 'Approve' : 'Approve reason'}
                </Button>
                <Button variant="ghost" icon="RotateCcw" disabled={busy === doc.id} onClick={() => setReasonAction('reupload_required')}>
                  Request correction
                </Button>
                <Button variant="danger" icon="X" disabled={busy === doc.id} onClick={() => setReasonAction('reject')}>
                  Reject
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function VerificationWorkspacePage() {
  const { applicationId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { role, hrCanDelete } = useAuth();
  const canDelete = role === ROLES.ADMIN || (role === ROLES.HR && hrCanDelete);
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [activeDoc, setActiveDoc] = useState(null);
  const [tab, setTab] = useState('action');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  // Journey state for the HRStageNav — null while loading, undefined if no
  // onboarding case exists yet (offer not accepted), otherwise the case row.
  const [onboardingCase, setOnboardingCase] = useState(null);
  const [journeyEmployee, setJourneyEmployee] = useState(null);

  const load = () => {
    listVerificationsForApplication(applicationId)
      .then((rows) => setDocs(rows || []))
      .catch((e) => setError(e.message || 'Could not load these documents.'));
  };
  useEffect(load, [applicationId]);

  useEffect(() => {
    let cancelled = false;
    getOnboardingCaseByApplicationId(applicationId).then((c) => {
      if (cancelled) return;
      setOnboardingCase(c || undefined);
      if (c) getEmployeeForCase(c.id).then((e) => !cancelled && setJourneyEmployee(e || undefined));
    }).catch(() => !cancelled && setOnboardingCase(undefined));
    return () => { cancelled = true; };
  }, [applicationId]);

  const stages = [
    { key: 'documents', label: 'Pre-Offer Documents', state: 'current' },
    { key: 'onboarding', label: 'Onboarding', state: onboardingCase ? 'done' : 'locked', onClick: onboardingCase && (() => navigate(`/hr/candidates/${onboardingCase.id}`)) },
    { key: 'joining', label: 'Joining', state: onboardingCase ? 'done' : 'locked', onClick: onboardingCase && (() => navigate(`/hr/candidates/${onboardingCase.id}/joining`)) },
    { key: 'employee', label: 'Employee', state: journeyEmployee ? 'done' : 'locked', onClick: journeyEmployee && (() => navigate(`/hr/employees/${journeyEmployee.id}`)) },
  ];

  const act = async (doc, action, remarks) => {
    setBusy(doc.id);
    try {
      await verifyDocument(doc.id, action, remarks);
      toast.success(
        action === 'approve' ? `${doc.requirement_name} approved.` : `${doc.requirement_name} sent back to the candidate.`
      );
      setActiveDoc(null);
      load();
    } catch (e) {
      toast.error(e.message || 'Could not save that decision.');
    } finally {
      setBusy(null);
    }
  };

  const viewDoc = async (doc) => {
    // Opened synchronously (before the await below) so the browser still
    // counts this as a direct result of the click and doesn't block it as a
    // popup — setting .location after the signed URL resolves.
    const win = window.open('', '_blank');
    try {
      const { url, fileName, files } = await getVerificationDocumentUrl(doc.source_document_id);
      const parts = files?.length ? files : [{ url, fileName, label: null }];
      if (win) win.location.href = parts[0].url;
      // A multi-file document (e.g. Aadhaar front + back) opens one tab per part.
      for (let i = 1; i < parts.length; i += 1) window.open(parts[i].url, '_blank');
    } catch (e) {
      win?.close();
      // Not a failure — some approved items were never actually uploaded
      // (e.g. accepted via "candidate cannot provide this"-style overrides
      // without a file attached). A plain info note, not an error toast.
      if (/no file on record/i.test(e.message || '')) {
        toast.info('No file was uploaded for this document.');
      } else {
        toast.error(e.message || 'Could not open this document.');
      }
    }
  };

  const first = docs?.[0];
  const approved = (docs || []).filter((d) => d.status === 'approved').length;
  const total = (docs || []).length;

  const doDelete = async () => {
    const ok = window.confirm(`Permanently delete ${first?.candidate_name || 'this candidate'}'s pre-offer documents? This removes every document and its review history for this application. This can't be undone.`);
    if (!ok) return;
    setDeleting(true);
    try {
      await deletePreOfferCandidate(applicationId);
      toast.success('Candidate deleted.');
      navigate('/hr/verification');
    } catch (e) {
      toast.error(e.message || 'Could not delete this candidate.');
    } finally {
      setDeleting(false);
    }
  };

  const tabs = useMemo(() => [
    { key: 'action', label: 'Action Required' },
    { key: 'all', label: 'All Documents' },
    ...DOCUMENT_CATEGORIES,
  ], []);

  const inTab = useMemo(() => {
    const all = docs || [];
    if (tab === 'action') return all.filter((d) => ACTIONABLE_STATUSES.includes(d.status));
    if (tab === 'all') return all;
    const cat = DOCUMENT_CATEGORIES.find((c) => c.key === tab);
    return all.filter((d) => cat?.reqKeys.includes(d.requirement_key));
  }, [docs, tab]);

  const statusOptions = useMemo(() => {
    const present = [...new Set(inTab.map((d) => d.status))];
    return present.map((s) => ({ value: s, label: STATUS_META[s]?.label || s }));
  }, [inTab]);

  const q = query.trim().toLowerCase();
  const rows = inTab
    .filter((d) => statusFilter === 'all' || d.status === statusFilter)
    .filter((d) => !q || (d.requirement_name || '').toLowerCase().includes(q));

  const renderRow = (doc) => {
    const meta = STATUS_META[doc.status] || STATUS_META.pending;
    const [clLabel, clTone] = CLASS_TAG[doc.requirement_class] || CLASS_TAG.optional;
    return (
      <tr key={doc.id}>
        <td>
          <div className="hr-cell-strong">{doc.requirement_name}</div>
          {doc.hr_remarks && doc.status !== 'approved' && (
            <div className="hr-cell-sub" style={{ color: 'var(--tag-amber-fg)' }}>Sent back: {doc.hr_remarks}</div>
          )}
        </td>
        <td><Tag tone={clTone}>{clLabel}</Tag></td>
        <td><Tag tone={meta.tone}>{meta.label}</Tag></td>
        <td style={{ textAlign: 'right' }}>
          <Button
            variant="ghost"
            icon="Eye"
            onClick={() => {
              setActiveDoc(doc);
              if (doc.kind === 'document') viewDoc(doc);
            }}
          >
            Review
          </Button>
        </td>
      </tr>
    );
  };

  return (
    <>
      <HRHeader
        title={first?.candidate_name || 'Candidate verification'}
        subtitle={first ? `${first.job_title} · ${first.application_code}` : ''}
        backTo="/hr/verification"
        backLabel="Pre-Offer Candidates"
        action={first && canDelete && (
          <Button variant="danger" icon="Trash2" onClick={doDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        )}
      />

      {error && <Card><p className="text-secondary">{error}</p></Card>}
      {docs === null && !error && <SkeletonBlock lines={4} />}

      {docs !== null && (
        <div className="hr-detail-grid">
          <Card
            title="Pre-offer documents"
            action={<Tag tone={approved === total ? 'green' : 'amber'}>{approved}/{total} approved</Tag>}
          >
            <div className="hr-tabs" style={{ marginBottom: 0 }}>
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`hr-tabs__tab${tab === t.key ? ' active' : ''}`}
                  onClick={() => { setTab(t.key); setStatusFilter('all'); }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <Toolbar
              search={{ value: query, onChange: setQuery, placeholder: 'Search documents…' }}
              filters={[{ label: 'Status', value: statusFilter, onChange: setStatusFilter, options: statusOptions }]}
            />

            <DataGrid
              columns={COLUMNS}
              rows={rows}
              renderRow={renderRow}
              empty={{ title: 'Nothing here', message: tab === 'action' ? 'Nothing needs your attention right now.' : 'No documents match this filter.' }}
            />
          </Card>

          <div className="hr-stack hr-actside">
            <HRStageNav stages={stages} />
          </div>
        </div>
      )}

      <ReviewModal
        doc={activeDoc}
        busy={busy}
        onClose={() => setActiveDoc(null)}
        onView={viewDoc}
        onAct={act}
      />
    </>
  );
}
