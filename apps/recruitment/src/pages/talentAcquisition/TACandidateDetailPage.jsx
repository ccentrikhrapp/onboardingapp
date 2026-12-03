import { Fragment, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Card from '../../components/ta/Card.jsx';
import Button from '../../components/ta/Button.jsx';
import RowMenu from '../../components/ta/RowMenu.jsx';
import Tag from '../../components/ta/Tag.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import AvatarStack from '../../components/ta/AvatarStack.jsx';
import ReasonModal from '../../components/workflow/ReasonModal.jsx';
import ScheduleInterviewModal from '../../components/workflow/ScheduleInterviewModal.jsx';
import RescheduleInterviewModal from '../../components/workflow/RescheduleInterviewModal.jsx';
import InterviewFeedbackModal from '../../components/workflow/InterviewFeedbackModal.jsx';
import { Modal, Drawer } from '../../components/common/Modal.jsx';
import { Field, Input } from '../../components/ta/Field.jsx';
import { getApplication, getApplicationEvents, decideApplication, startReview as startReviewApi, resendTaCandidateVerification, assignApplications, deleteApplication, listApplications } from '../../api/applications.js';
import { listInterviewRounds, scheduleInterview, recordInterviewFeedback, resendInterviewInvitation, rescheduleInterviewRound, freezeCandidate } from '../../api/interviews.js';
import { getOfferStatus, getOffer, sendOffer, acceptOffer } from '../../api/offers.js';
import { listApplicationDocuments } from '../../api/documents.js';
import { summarizeDocuments } from '../../utils/documentRules.js';
import TADocumentReview from '../../components/ta/TADocumentReview.jsx';
import ResumeViewer from '../../components/ta/ResumeViewer.jsx';
import NotesPanel from '../../components/ta/NotesPanel.jsx';
import { resumeUrl } from '../../api/resumes.js';
import { applicationFromDb } from '../../api/mappers.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { listTAs } from '../../api/staff.js';
import {
  APP_STATUS,
  PIPELINE_STAGES,
  stageIndexForStatus,
  stageBadgeForStatus,
} from '../../constants/statuses.js';
import { formatDate } from '../../utils/format.js';

// Real, not fabricated: just the candidate's own stated notice period,
// reframed as an estimated joining ETA. "Immediate" -> 0 days; anything
// unparsed (custom text, blank) -> null, so the card hides rather than
// show a wrong number.
function estimatedJoinDays(noticePeriod) {
  if (!noticePeriod) return null;
  if (/immediate/i.test(noticePeriod)) return 0;
  const m = noticePeriod.match(/\d+/);
  return m ? Number(m[0]) : null;
}

const IN_INTERVIEW = [
  APP_STATUS.INTERVIEW_PLANNING, APP_STATUS.INTERVIEW_IN_PROGRESS,
  APP_STATUS.INTERVIEW_PASSED, APP_STATUS.INTERVIEW_FAILED,
];
const CAN_OFFER_STAGE = [APP_STATUS.DOC_VERIFICATION, APP_STATUS.DOCS_VERIFIED];
const OFFER_SENT_STAGE = [APP_STATUS.OFFER_ISSUED, APP_STATUS.OFFER_ACCEPTED, APP_STATUS.OFFER_DECLINED];
const OFFER_STATUS_LABEL = { draft: 'Draft', sent: 'Sent', viewed: 'Viewed', accepted: 'Accepted', declined: 'Declined', expired: 'Expired' };
const OFFER_STATUS_TONE = { draft: 'grey', sent: 'blue', viewed: 'blue', accepted: 'green', declined: 'red', expired: 'grey' };
const ROUND_DECISION_LABEL = { advance: 'Advance', further_review: 'Further Review', not_progressing: 'Not Moving Forward' };
const ROUND_DECISION_TONE = { advance: 'green', further_review: 'amber', not_progressing: 'red' };
// The candidate's one-time answer to the interview email (interview_rounds.candidate_response).
const CANDIDATE_RESPONSE = {
  accepted: { label: 'Candidate: Accepted', tone: 'green' },
  declined: { label: 'Candidate: Declined', tone: 'red' },
};
const ATS_RECOMMENDATION_TONE = { 'Strong Match': 'green', 'Good Match': 'blue', 'Partial Match': 'amber', 'Low Match': 'red' };
const PLATFORM_LABEL = { teams: 'Microsoft Teams', google_meet: 'Google Meet' };
/* A ring gauge drawn with two stacked SVG circles (track + progress arc) —
   no chart library needed for one number. */
function ScoreRing({ value = 0, size = 128, stroke = 12, color = 'var(--ta-coral)' }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ta-line-soft)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} strokeLinecap="round"
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(size * 0.23), fontWeight: 800, color: 'var(--ta-ink)',
      }}>
        {Math.round(pct)}
      </div>
    </div>
  );
}

// advance/further_review/not_progressing -> 100/50/0, averaged across every
// round that actually has feedback yet. Returns null (never 0) when no round
// has been scored, so the tile can hide instead of showing a misleading 0%.
function avgInterviewScore(rounds) {
  const scores = (rounds || [])
    .map((r) => r.interview_feedback?.[0]?.decision)
    .filter(Boolean)
    .map((d) => ({ advance: 100, further_review: 50, not_progressing: 0 }[d]));
  if (!scores.length) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

/* Server-computed match between this application and its job (see
   supabase/functions/_shared/ats.ts) — informational for TA, never gates
   the review actions below it. Every number here is a real computed
   field (ats.* or derived from already-loaded interview feedback) —
   nothing invented. */
function AtsCard({ ats, rounds }) {
  if (!ats) return null;
  const metrics = [
    ['Skills match', ats.skillsMatch],
    ['Experience match', ats.experienceMatch],
    ['JD Keywords match', ats.jdKeywordMatch],
    ['Education match', ats.educationMatch],
  ];
  const interviewScore = avgInterviewScore(rounds);
  if (interviewScore != null) metrics.push(['Avg Interview Score', interviewScore]);
  const totalReq = (ats.matchedSkills?.length || 0) + (ats.missingSkills?.length || 0);
  return (
    <div className="ta-ats">
      <div className="ta-ats__row">
        {metrics.map(([label, value]) => (
          <div key={label} className="ta-ats__tile">
            <ScoreRing value={value} size={56} stroke={6} color="var(--ta-ink)" />
            <div className="ta-ats__label">{label}</div>
          </div>
        ))}

        <div className="ta-ats__score">
          <div className="ta-ats__score-head">
            <span>ATS Match Score</span>
            <Tag tone={ATS_RECOMMENDATION_TONE[ats.recommendation] || 'grey'}>{ats.recommendation}</Tag>
          </div>
          <ScoreRing value={ats.overall} size={86} stroke={9} color="var(--ta-ink)" />
          {totalReq > 0 && <span className="ta-cell-sub">{ats.matchedSkills.length} of {totalReq} requirements matched</span>}
        </div>
      </div>

      {totalReq > 0 && (
        <div className="ta-ats__skills">
          <span className="ta-info__label">Skill & experience requirements</span>
          <div className="ta-ats__checklist">
            {ats.matchedSkills.map((s) => (
              <span key={s} className="ta-ats__check is-met"><Icon name="Check" size={13} /> {s}</span>
            ))}
            {ats.missingSkills.map((s) => (
              <span key={s} className="ta-ats__check"><Icon name="X" size={13} /> {s}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const STAGE_LABEL = {
  application: 'Applied', ta_review: 'Screening', interview: 'Interview',
  documents: 'Documents', offer: 'Offer', onboarding_verification: 'Verification', onboarding: 'Hired',
};
/* Horizontal stage stepper — built from the real PIPELINE_STAGES/
   stageIndexForStatus this app already uses for the table badge. Every
   configured stage renders (upcoming ones in grey, with no date — a date
   only appears once a stage is actually reached), so the full real
   workflow shape is visible, not just how far this one candidate got. */
function StageStepper({ status, submittedAt, events, rejected }) {
  const currentIdx = stageIndexForStatus(status);
  const enteredCurrentAt = events?.length ? events[events.length - 1].at : null;
  return (
    <div className="ta-stagesteps">
      {PIPELINE_STAGES.map((s, i) => {
        const date = i === 0 ? submittedAt : i === currentIdx ? enteredCurrentAt : null;
        const isCurrent = i === currentIdx;
        const isDone = i < currentIdx;
        return (
          <Fragment key={s.key}>
            <div className={`ta-stagesteps__step${isCurrent ? (rejected ? ' is-rejected' : ' is-current') : ''}${isDone ? ' is-done' : ''}`}>
              <span className="ta-stagesteps__dot">{isDone ? <Icon name="Check" size={12} /> : i + 1}</span>
              <span className="ta-stagesteps__label">{STAGE_LABEL[s.key]}</span>
              {date && <span className="ta-stagesteps__date">{formatDate(date)}</span>}
            </div>
            {i < PIPELINE_STAGES.length - 1 && <span className={`ta-stagesteps__sep${isDone ? ' is-done' : ''}`} />}
          </Fragment>
        );
      })}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="ta-info__item">
      <span className="ta-info__label">{label}</span>
      <span className="ta-info__value">{value || '—'}</span>
    </div>
  );
}

/* Small pill above the workflow card's heading — same step label the
   stepper above already shows, just repeated as a quiet badge. */
function WorkflowTitle({ step, label }) {
  return (
    <div>
      <span className="ta-workflow-pill"><Icon name="ClipboardList" size={13} /> {label}</span>
      <div className="ta-workflow-title">Step {step} · {label}</div>
    </div>
  );
}

const IN_REVIEW = [APP_STATUS.SUBMITTED, APP_STATUS.TA_REVIEW];

/* Which numbered pipeline page a status belongs to — Application Review (1)
   -> Interview (2) -> Documents (3) -> Offer (4). Monotonic: a candidate's
   page only ever moves forward as their status advances, never back. */
function pipelineStepForStatus(status) {
  if (IN_INTERVIEW.includes(status)) return 2;
  if (status === APP_STATUS.DOC_VERIFICATION) return 3;
  // DOCS_VERIFIED means every pre-offer document has cleared — the Offer
  // step needs to be reachable right away here, not just once an offer has
  // already been sent (OFFER_SENT_STAGE), otherwise there's no way to ever
  // click through to send the first offer.
  if (status === APP_STATUS.DOCS_VERIFIED || OFFER_SENT_STAGE.includes(status)) return 4;
  return 1;
}

/* Database application + timeline -> the shape this page renders. */
function adaptRemote(a, events) {
  if (!a) return null;
  return {
    id: a.id,
    candidateId: a.code, // misnamed historically — this is actually the Application code (APP-...); see candidateCode below for the real Candidate ID
    candidateCode: a.candidateCode,
    status: a.status,
    jobId: a.jobId,
    jobTitle: a.jobTitle,
    interviewPlan: a.interviewPlan,
    isGeneral: !a.jobId,
    source: a.source === 'ta_link' ? 'TA link' : a.source === 'ta_sourced' ? 'TA Sourced' : 'Careers',
    rawSource: a.source,
    candidateEmail: a.candidateEmail,
    submittedAt: a.submittedAt,
    assignedTaId: a.assignedTo,
    assignedTo: a.assignedToName || (a.assignedTo ? 'Assigned' : null),
    returnReason: a.returnReason,
    rejectReason: a.rejectReason,
    cooldownUntil: a.cooldownUntil,
    cooldownReason: a.cooldownReason,
    personal: a.personal || {},
    professional: a.professional || {},
    education: a.education || [],
    additional: a.additional || {},
    atsScore: a.atsScore || null,
    resumePath: a.resumePath || null,
    resumeMeta: a.resumeMeta || null,
    events: (events || []).map((e) => ({
      id: e.id, title: e.title, description: e.description, at: e.created_at, actor: e.actor_label || 'System',
    })),
  };
}

export default function TACandidateDetailPage() {
  const { candidateId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { role } = useApp();
  const isAdminTier = role === 'admin' || role === 'admin_ta';

  const [tas, setTas] = useState([]);
  useEffect(() => {
    if (isAdminTier) listTAs().then(setTas).catch(() => setTas([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminTier]);
  const [assignTo, setAssignTo] = useState('');
  const [assigning, setAssigning] = useState(false);

  const [remote, setRemote] = useState({ loading: true, app: null });
  const reloadRemote = () => {
    Promise.all([getApplication(candidateId), getApplicationEvents(candidateId)])
      .then(([a, ev]) => setRemote({ loading: false, app: adaptRemote(applicationFromDb(a), ev) }))
      .catch(() => setRemote({ loading: false, app: null }));
  };
  useEffect(() => {
    reloadRemote();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateId]);

  const app = remote.app;

  // Prev/Next through the candidate queue — same default order as the Job
  // Candidates table (newest submission first), fetched once so this works
  // no matter which page the TA arrived from.
  const [queue, setQueue] = useState(null);
  useEffect(() => {
    listApplications()
      .then((list) => setQueue((list || []).map((r) => r.id)))
      .catch(() => setQueue([]));
  }, []);
  const queueIndex = queue ? queue.indexOf(candidateId) : -1;
  const prevId = queue && queueIndex > 0 ? queue[queueIndex - 1] : null;
  const nextId = queue && queueIndex >= 0 && queueIndex < queue.length - 1 ? queue[queueIndex + 1] : null;

  // Pipeline is shown one page at a time (Step 1/2/3), not stacked. Opening
  // the candidate lands on whichever page they're currently at; completing
  // a step's action (advance, request documents, send offer...) moves the
  // status forward, which carries the page forward with it automatically.
  // Earlier pages stay reachable via the step tabs, for reference only.
  const [activeStep, setActiveStep] = useState(1);
  const maxStep = app?.status ? pipelineStepForStatus(app.status) : 1;
  const seenMaxStepRef = useRef(null);
  useEffect(() => {
    if (!app?.status) return;
    if (seenMaxStepRef.current === null || maxStep > seenMaxStepRef.current) {
      setActiveStep(maxStep);
    }
    seenMaxStepRef.current = maxStep;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.status]);

  const [modal, setModal] = useState(null); // 'return' | 'reject' | 'schedule' | 'freeze'
  const [reschedulingRound, setReschedulingRound] = useState(null);
  const [rescheduling, setRescheduling] = useState(false);
  const [freezing, setFreezing] = useState(false);
  // Candidate-information nav — overview | contact | experience | resume —
  // kept separate from the recruitment workflow (the stepper below it,
  // Application review/Interview/Documents/Offer) and from Activity
  // (a right-side drawer, not a tile at all): three different kinds of
  // information were previously flattened into one six-item tab row.
  const [section, setSection] = useState('overview');
  const [activityOpen, setActivityOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [showAllAct, setShowAllAct] = useState(false);
  const [rounds, setRounds] = useState([]);
  // HR is always the final round: once it exists nothing else can be scheduled,
  // and no round can be added while the previous one is still open.
  const hrFinalRound = rounds.find((r) => r.is_hr_final);
  const openRound = rounds.find((r) => r.status === 'scheduled');
  // With a job plan, the next round is fixed: its planned name, or HR as the last slot.
  const plan = app?.interviewPlan ?? null;
  const nextSlot = rounds.length + 1;
  const plannedRound = plan
    ? nextSlot <= plan.length
      ? { name: plan[nextSlot - 1], isHr: false }
      : { name: 'HR Final Interview', isHr: true }
    : null;
  const [feedbackFor, setFeedbackFor] = useState(null); // round being scored
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(null); // round id currently resending its invitation
  const [resendingVerification, setResendingVerification] = useState(false);
  const [offerStatus, setOfferStatus] = useState(null);
  const [offer, setOffer] = useState(null);
  const [docs, setDocs] = useState([]);
  const [acceptingOffer, setAcceptingOffer] = useState(false);
  const [assignedRole, setAssignedRole] = useState('');
  const [assignedRoleError, setAssignedRoleError] = useState('');

  const reloadRounds = () => {
    if (candidateId) listInterviewRounds(candidateId).then(setRounds).catch(() => setRounds([]));
  };
  useEffect(reloadRounds, [candidateId]);

  const reloadDocs = () => {
    if (candidateId) listApplicationDocuments(candidateId).then(setDocs).catch(() => setDocs([]));
  };
  useEffect(reloadDocs, [candidateId]);

  // `file` picks one part of a multi-file document (e.g. Aadhaar back side).
  // Previously opened a small popup (DocumentPreviewModal, max-width 960px) —
  // now goes straight to the dedicated full-page verification screen instead,
  // landing on the specific file/slot that was clicked, same as "Verify" does
  // but pre-selecting which part to show first.
  const viewDoc = (d, file = null) => {
    const slot = file?.slot;
    navigate(`/ta/candidates/${candidateId}/documents/${d.id}/verify${slot ? `?slot=${encodeURIComponent(slot)}` : ''}`);
  };

  // Full Resume — opens straight in a new tab on the one click, instead of
  // loading the file into this page first. window.open is called
  // synchronously, inside the click itself, before the signed URL is even
  // fetched: a blank tab opened later, once that async call resolves, gets
  // blocked by the browser's popup blocker (it no longer looks like a
  // direct result of the click) — opening blank now and redirecting it
  // once the URL is ready keeps it inside that window. No 'noopener' here:
  // that flag makes window.open() return null specifically so the opener
  // can't control the new tab — exactly the handle this needs to later set
  // its location. Not a cross-origin-link risk here anyway: the tab starts
  // blank and is only ever pointed at our own signed storage URL.
  const openResume = () => {
    setSection('resume');
    if (!app?.resumePath) return;
    const win = window.open('', '_blank');
    resumeUrl(app.resumePath)
      .then((url) => { if (win) win.location.href = url; })
      .catch(() => { win?.close(); toast.error('Could not open this resume.'); });
  };

  const reloadOffer = () => {
    if (!candidateId) return;
    getOfferStatus(candidateId).then(setOfferStatus).catch(() => setOfferStatus(null));
    getOffer(candidateId).then(setOffer).catch(() => setOffer(null));
  };
  useEffect(reloadOffer, [candidateId]);


  useEffect(() => {
    if (!app || app.status !== APP_STATUS.SUBMITTED) return;
    startReviewApi(app.id).then(reloadRemote).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.id, app?.status]);

  if (remote.loading) {
    return <div className="cx-loading" style={{ padding: 48 }}>Loading candidate…</div>;
  }

  if (!app) {
    return (
      <EmptyState icon="UserX" title="Candidate not found" message="This candidate may have been removed."
        action={<Button variant="ghost" onClick={() => navigate('/ta/candidates')}>Back to candidates</Button>} />
    );
  }

  const name = `${app.personal.firstName} ${app.personal.lastName}`;
  const p = app.personal;
  const pr = app.professional;
  const badge = stageBadgeForStatus(app.status);

  const rejected = app.status === APP_STATUS.REJECTED;
  const enteredCurrentAt = app.events?.length ? app.events[app.events.length - 1].at : app.submittedAt;
  const daysInStage = enteredCurrentAt
    ? Math.max(0, Math.floor((Date.now() - new Date(enteredCurrentAt).getTime()) / 86400000))
    : null;

  // The button text reads from the real configured pipeline order
  // (PIPELINE_STAGES), not a hardcoded label — it always names whatever
  // stage actually comes next for this status.
  const nextStage = PIPELINE_STAGES[stageIndexForStatus(app.status) + 1];
  const advanceLabel = nextStage ? `Proceed to ${STAGE_LABEL[nextStage.key]}` : 'Mark as Hired';

  const doAssign = async () => {
    if (!assignTo) return;
    setAssigning(true);
    try {
      await assignApplications([app.id], assignTo);
      toast.success('Application assigned.');
      setAssignTo('');
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not assign this application.');
    } finally {
      setAssigning(false);
    }
  };

  // TA review decision — calls the real edge function and refreshes. Guarded
  // against a fast double-click firing the same decision twice (the second
  // request would otherwise reach the server and come back as a confusing
  // "cannot advance from X" error instead of being silently prevented here).
  const decide = async (action, reason, msg) => {
    if (busy) return;
    setBusy(true);
    try {
      await decideApplication(app.id, action, reason);
      await reloadRemote();
      toast.success(msg);
    } catch (e) {
      toast.error(e.message || 'Could not complete that action.');
    } finally {
      setBusy(false);
    }
  };

  // Scheduling the round and notifying the candidate are two separate
  // outcomes — a failed email never gets reported as if it were a success.
  const doSchedule = async (payload) => {
    setBusy(true);
    try {
      const result = await scheduleInterview({ applicationId: app.id, ...payload });
      setModal(null);
      if (result.emailStatus === 'queued') {
        toast.success(`Interview scheduled. The invitation is being sent to ${result.candidateEmail}.`);
        // The email goes out just after the reply — refresh the round so it shows sent / failed.
        setTimeout(reloadRounds, 6000);
      } else if (result.emailStatus === 'no_email') {
        toast.success('Interview scheduled. This candidate has no email on file, so no invitation was sent.');
      } else {
        toast.error('Interview scheduled, but the candidate email could not be sent. You can retry from the round below.');
      }
      reloadRounds();
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not schedule the interview.');
    } finally {
      setBusy(false);
    }
  };

  const resendFor = async (round) => {
    setResending(round.id);
    try {
      const result = await resendInterviewInvitation(round.id);
      if (result.emailStatus === 'sent') {
        toast.success(`Invitation sent successfully to ${result.candidateEmail}.`);
      } else {
        toast.error('Unable to send invitation. Please try again.');
      }
      reloadRounds();
    } catch (e) {
      toast.error(e.message || 'Unable to send invitation. Please try again.');
    } finally {
      setResending(null);
    }
  };

  const doReschedule = async (payload) => {
    setRescheduling(true);
    try {
      const result = await rescheduleInterviewRound(payload);
      setReschedulingRound(null);
      toast.success(
        result.emailStatus === 'queued'
          ? `Rescheduled. A new invitation is being sent to ${result.candidateEmail}.`
          : 'Rescheduled, but the new invitation could not be sent. Use "Resend invitation" once fixed.'
      );
      reloadRounds();
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not reschedule this round.');
    } finally {
      setRescheduling(false);
    }
  };

  const doFreeze = async (reason) => {
    if (!app) return;
    setFreezing(true);
    try {
      const result = await freezeCandidate({ applicationId: app.id, days: 90, reason });
      setModal(null);
      toast.success(`Candidate frozen until ${new Date(result.cooldownUntil).toLocaleDateString('en-IN', { dateStyle: 'medium' })}.`);
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not freeze this candidate.');
    } finally {
      setFreezing(false);
    }
  };

  const resendVerification = async () => {
    setResendingVerification(true);
    try {
      const result = await resendTaCandidateVerification(app.id);
      if (result.emailStatus === 'sent') {
        toast.success(`Verification link sent to ${result.candidateEmail}.`);
      } else {
        toast.error('Unable to send the verification link. Please try again.');
      }
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Unable to send the verification link. Please try again.');
    } finally {
      setResendingVerification(false);
    }
  };

  const doSendOffer = async () => {
    if (!assignedRole.trim()) {
      setAssignedRoleError('Assigned Role is required.');
      return;
    }
    setBusy(true);
    try {
      // designation is the only term this app records for the TA — HR fills
      // in everything else (department, location, joining date) during its
      // own onboarding process, not here.
      await sendOffer({ applicationId: app.id, designation: assignedRole.trim() });
      setModal(null);
      toast.success(`Offer marked as sent — role assigned: ${assignedRole.trim()}.`);
      reloadOffer();
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not record the offer.');
    } finally {
      setBusy(false);
    }
  };

  const doAcceptOffer = async () => {
    if (!offer?.id) return;
    setAcceptingOffer(true);
    try {
      await acceptOffer(offer.id);
      toast.success('Offer marked as accepted — HR onboarding has been notified.');
      reloadOffer();
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not record the acceptance.');
    } finally {
      setAcceptingOffer(false);
    }
  };

  const doFeedback = async (payload) => {
    setBusy(true);
    try {
      await recordInterviewFeedback({ roundId: feedbackFor.id, ...payload });
      setFeedbackFor(null);
      toast.success('Feedback saved.');
      reloadRounds();
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Could not save the feedback.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ta-mono">
      <TAHeader />

      <div className="ta-candnav">
        <button type="button" className="ta-topbar__back" onClick={() => navigate('/ta/candidates')}>
          <Icon name="ArrowLeft" size={13} /> Candidates
        </button>
        <span className="ta-candnav__crumb">/ Candidate Profile</span>
        {queueIndex >= 0 && (
          <>
            <span className="ta-candnav__pos">{queueIndex + 1} of {queue.length} candidates</span>
            <span className="ta-candnav__btns">
              <button type="button" className="ta-btn ta-btn--pill" disabled={!prevId} onClick={() => navigate(`/ta/candidates/${prevId}`)}>
                <Icon name="ChevronLeft" size={14} /> Prev
              </button>
              <button type="button" className="ta-btn ta-btn--gradient ta-btn--pill" disabled={!nextId} onClick={() => navigate(`/ta/candidates/${nextId}`)}>
                Next <Icon name="ChevronRight" size={14} />
              </button>
            </span>
          </>
        )}
      </div>

      {/* ---------- Candidate identity header — name, IDs, job, status and
          the cross-cutting actions (reassign, open Activity) all stay
          visible no matter which of the 4 info tiles below is open. ---------- */}
      <Card>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <strong className="ta-profile-name">{name}</strong>
              <Tag tone={badge.tone}>{badge.label}</Tag>
            </div>
            <div className="ta-cell-sub">
              {app.candidateId}{app.candidateCode ? ` · ${app.candidateCode}` : ''} · applied for <span className="ta-candnav__jobtitle">{app.jobTitle}</span>
            </div>
            {(pr.currentJobTitle || p.currentLocation) && (
              <div className="ta-profile-meta">
                {pr.currentJobTitle && <span><Icon name="Briefcase" size={13} /> {pr.currentJobTitle}{pr.currentCompany ? ` at ${pr.currentCompany}` : ''}</span>}
                {p.currentLocation && <span><Icon name="MapPin" size={13} /> {p.currentLocation}</span>}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {isAdminTier && (
              <>
                <select className="ta-select ta-select--pill" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign to">
                  <option value="">{app.assignedTaId ? `Reassign (now: ${app.assignedTo || 'Unassigned'})` : 'Assign to…'}</option>
                  {tas.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
                </select>
                {assignTo && <Button variant="ghost" onClick={doAssign} disabled={assigning}>{assigning ? 'Assigning…' : 'Assign'}</Button>}
              </>
            )}
            {/* Activity/Notes are contextual side drawers, not primary actions —
                tucked behind one overflow menu so Send Email is the only
                obviously-primary button in this row. */}
            <RowMenu items={[
              { label: 'Activity', onClick: () => setActivityOpen(true) },
              { label: 'Notes', onClick: () => setNotesOpen(true) },
            ]} />
            {p.email && (
              <a className="ta-btn ta-btn--gradient" href={`mailto:${p.email}`}><Icon name="Mail" size={14} /> Send Email</a>
            )}
          </div>
        </div>

        {/* Real fields only — a compact structured strip, not dashboard-style
            statistic tiles: subtle tints, thin separators, small icons. */}
        <div className="ta-infostrip">
          <div className="ta-infostrip__item ta-infostrip__item--blue">
            <Icon name="GraduationCap" size={14} />
            <div><span className="ta-infostrip__label">Experience</span><span className="ta-infostrip__value">{pr.totalExperience ? `${pr.totalExperience} yrs` : '—'}</span></div>
          </div>
          <div className="ta-infostrip__item ta-infostrip__item--green">
            <Icon name="Clock3" size={14} />
            <div><span className="ta-infostrip__label">Notice Period</span><span className="ta-infostrip__value">{pr.noticePeriod || '—'}</span></div>
          </div>
          <div className="ta-infostrip__item ta-infostrip__item--purple">
            <Icon name="FileText" size={14} />
            <div><span className="ta-infostrip__label">Application Type</span><span className="ta-infostrip__value">{app.isGeneral ? 'General' : 'Specific vacancy'}</span></div>
          </div>
          <div className="ta-infostrip__item ta-infostrip__item--orange">
            <Icon name="Globe" size={14} />
            <div><span className="ta-infostrip__label">Source</span><span className="ta-infostrip__value">{app.source || '—'}</span></div>
          </div>
          <div className="ta-infostrip__item ta-infostrip__item--teal">
            <Icon name="CalendarDays" size={14} />
            <div><span className="ta-infostrip__label">Submitted</span><span className="ta-infostrip__value">{formatDate(app.submittedAt)}</span></div>
          </div>
          <div className="ta-infostrip__item ta-infostrip__item--blue">
            <Icon name="UserRoundCheck" size={14} />
            <div><span className="ta-infostrip__label">Assigned To</span><span className="ta-infostrip__value">{app.assignedTo || 'Unassigned'}</span></div>
          </div>
          {openRound?.scheduled_at && (
            <div className="ta-infostrip__item ta-infostrip__item--purple">
              <Icon name="CalendarClock" size={14} />
              <div><span className="ta-infostrip__label">Next Interview</span><span className="ta-infostrip__value">{formatDate(openRound.scheduled_at)}</span></div>
            </div>
          )}
        </div>

        {/* Replaces the old flat progress bar — the same stage data
            (stageIndexForStatus/PIPELINE_STAGES), drawn as a stepper. Shown
            even when rejected, so the timeline shows exactly where the
            application was closed. */}
        {(
          <div className="ta-stagesteps-row">
            <StageStepper status={app.status} submittedAt={app.submittedAt} events={app.events} rejected={rejected} />
            {!rejected && daysInStage != null && (
              <div className="ta-stagesteps-days">
                <span className="ta-stagesteps-days__n">{daysInStage}</span>
                <span className="ta-stagesteps-days__label">day{daysInStage === 1 ? '' : 's'} in current stage</span>
              </div>
            )}
            {!rejected && app.status !== APP_STATUS.EMPLOYEE && estimatedJoinDays(pr.noticePeriod) != null && (
              <div className="ta-stagesteps-eta">
                <Icon name="Trophy" size={18} />
                <div>
                  <span className="ta-stagesteps-eta__n">{estimatedJoinDays(pr.noticePeriod)}</span>
                  <span className="ta-stagesteps-eta__label">Days to Join (ETA)</span>
                </div>
              </div>
            )}
          </div>
        )}
        {app.status === APP_STATUS.RETURNED && (
          <div className="ta-note ta-note--warn" style={{ marginTop: 12, marginBottom: 0 }}><Icon name="RotateCcw" size={15} /> Returned to candidate: {app.returnReason}</div>
        )}
        {rejected && (
          <div className="ta-note ta-note--err" style={{ marginTop: 12, marginBottom: 0 }}><Icon name="XCircle" size={15} /> Application closed{app.rejectReason ? `: ${app.rejectReason}` : ''}</div>
        )}
        {app.cooldownUntil && new Date(app.cooldownUntil) > new Date() && (
          <div className="ta-note ta-note--info" style={{ marginTop: 12, marginBottom: 0, flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
            <div><Icon name="Snowflake" size={15} /> <strong>Candidate frozen</strong> until {new Date(app.cooldownUntil).toLocaleDateString('en-IN', { dateStyle: 'medium' })} — no interview can be rescheduled until then.</div>
            {app.cooldownReason && <div className="ta-cell-sub">Reason: {app.cooldownReason}</div>}
          </div>
        )}
      </Card>
      <div style={{ height: 14 }} />

      <AtsCard ats={app.atsScore} rounds={rounds} />

      {/* ---------- Candidate info nav — exactly four tiles. Documents is a
          recruitment-workflow stage (see the stepper below, not a tile),
          and Activity is the drawer opened from the header above — neither
          belongs alongside Overview/Contact/Experience/Resume, which are
          all "information about this person", not process state. ---------- */}
      <Card bodyStyle={{ padding: 0 }}>
        <div className="ta-pilltabs" style={{ margin: 14 }}>
          {[
            ['overview', 'Overview', 'LayoutDashboard'],
            ['contact', 'Contact & Profile', 'User'],
            ['experience', 'Experience & Education', 'GraduationCap'],
            ['resume', 'Full Resume', 'FileText'],
          ].map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              className={`ta-pilltabs__tab${section === k ? ' active' : ''}`}
              aria-current={section === k ? 'page' : undefined}
              onClick={() => (k === 'resume' ? openResume() : setSection(k))}
            >
              <Icon name={icon} size={15} /> {label}
            </button>
          ))}
        </div>
        <div style={{ padding: 16 }}>

        {section === 'overview' && (
          <div className="ta-snapshot">
            {/* Current stage (the Tag next to the name), current role and
                location (the sub-line under the name) are already visible
                in the header above — not repeated here. */}
            <dl className="ta-snapshot__list">
              {[
                // Section 8 of the onboarding workflow: once HR converts
                // this candidate, the Employee ID and when it happened
                // must be visible here — not just in the HR app.
                app.additional?.employeeCode ? ['Employee ID', app.additional.employeeCode] : null,
                app.additional?.employeeCode
                  ? ['Converted on', formatDate(app.events.find((e) => e.title === 'Employee ID Created')?.at)]
                  : null,
                // Experience, notice period, application type, source,
                // submitted date and assigned TA are already shown in the
                // info strip above — not repeated here.
                ['Last working day', pr.lastWorkingDay ? formatDate(pr.lastWorkingDay) : null],
              ].filter(Boolean).filter(([, v]) => v).map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </div>
        )}

        {section === 'contact' && (
          <>
            <div className="ta-info">
              <Info label="Email" value={p.email} />
              <Info label="Mobile" value={p.mobile} />
              <Info label="Current location" value={p.currentLocation} />
              <Info label="Preferred location" value={p.preferredLocation} />
            </div>
            <a className="ta-btn ta-btn--ghost" href={`mailto:${p.email}`} style={{ marginTop: 16 }}>
              <Icon name="Mail" size={15} /> Mail to
            </a>
          </>
        )}

        {section === 'experience' && (
          <>
            <h4 className="ta-card__title" style={{ margin: '0 0 10px' }}>Experience</h4>
            <div className="ta-info">
              <Info label="Current title" value={pr.currentJobTitle} />
              <Info label="Current company" value={pr.currentCompany} />
              <Info label="Total experience" value={pr.totalExperience ? `${pr.totalExperience} years` : '—'} />
              <Info label="Relevant experience" value={pr.relevantExperience ? `${pr.relevantExperience} years` : '—'} />
              <Info label="Notice period" value={pr.noticePeriod} />
              <Info label="Last working day" value={pr.lastWorkingDay ? formatDate(pr.lastWorkingDay) : '—'} />
            </div>
            <div style={{ height: 20 }} />
            <h4 className="ta-card__title" style={{ margin: '0 0 10px' }}>Skills</h4>
            <div className="ta-skills" style={{ marginBottom: 20 }}>
              {(pr.skills || []).length ? pr.skills.map((s) => <span key={s} className="ta-skill">{s}</span>) : <span className="ta-cell-mute">No skills listed</span>}
            </div>
            <h4 className="ta-card__title" style={{ margin: '0 0 10px' }}>Education</h4>
            {(app.education || []).length === 0 && <p className="ta-cell-mute">No education details on file.</p>}
            {(app.education || []).map((e, i) => (
              <div key={e.id || i} className="ta-info__item" style={{ marginBottom: 8 }}>
                <span className="ta-info__label">{e.qualification || `Education ${i + 1}`}</span>
                <span className="ta-info__value">{[e.university, e.specialization, e.year].filter(Boolean).join(' · ') || '—'}</span>
              </div>
            ))}
          </>
        )}

        {section === 'resume' && (
          <ResumeViewer resumePath={app.resumePath} resumeMeta={app.resumeMeta} />
        )}

        </div>
      </Card>
      <div style={{ height: 14 }} />

      {/* ---------- Recruitment workflow — a separate concern from the info
          tiles above: this is process state (what stage is this candidate
          at, what can be done right now), always visible regardless of
          which info tile is open, not nested inside "Overview" the way it
          used to be. Stage labels, gating (maxStep) and every action here
          are completely unchanged from before — only where this renders on
          the page moved. ---------- */}
      {!(app.status === 'DRAFT' && app.rawSource === 'ta_sourced') && (
        <>
          <Card bodyStyle={{ padding: '12px 16px' }}>
            <div className="ta-stepper">
              {[[1, 'Application review'], [2, 'Interview'], [3, 'Documents'], [4, 'Offer']]
                .filter(([n]) => n <= maxStep)
                .map(([n, label], i, arr) => (
                  <Fragment key={n}>
                    <button
                      type="button"
                      className={`ta-step${activeStep === n ? ' is-active' : ''}`}
                      onClick={() => setActiveStep(n)}
                    >
                      <span className="ta-step__num">{n < activeStep ? <Icon name="Check" size={12} /> : n}</span>
                      <span className="ta-step__label">{label}</span>
                    </button>
                    {i < arr.length - 1 && <span className="ta-step__sep" />}
                  </Fragment>
                ))}
            </div>
          </Card>
          <div style={{ height: 14 }} />
        </>
      )}

      {app.status === 'DRAFT' && app.rawSource === 'ta_sourced' ? (
            <Card title="Candidate verification">
              <div className="ta-note ta-note--warn" style={{ marginBottom: 12 }}>
                <Icon name="Clock3" size={15} /> Awaiting candidate verification — {app.candidateEmail} has not confirmed this application yet.
              </div>
              <p className="ta-cell-sub" style={{ marginBottom: 12 }}>
                This candidate was created from an uploaded resume. Once they open the verification link, review and confirm their details, it will enter the normal recruitment pipeline.
              </p>
              <Button icon="Send" disabled={resendingVerification} onClick={resendVerification}>
                {resendingVerification ? 'Sending…' : 'Resend Verification Link'}
              </Button>
            </Card>
      ) : activeStep === 1 ? (
            <Card className="ta-workflow-card" title={<WorkflowTitle step={1} label="Application review" />}>
                {IN_REVIEW.includes(app.status) ? (
              <>
                <p className="ta-cell-sub" style={{ marginBottom: 12 }}>
                  Check the profile against the role, then take the candidate forward to interviews or send the application back.
                </p>
                <div className="ta-btnrow">
                  <Button className="ta-btn--gradient" icon="ArrowRight" disabled={busy} onClick={() => decide('advance', null, 'Candidate advanced to the interview stage.')}>{advanceLabel}</Button>
                  <Button variant="ghost" icon="RotateCcw" disabled={busy} onClick={() => setModal('return')}>Request update</Button>
                  <Button variant="ghost" icon="XCircle" disabled={busy} onClick={() => setModal('reject')}>Close application</Button>
                </div>
              </>
            ) : app.status === APP_STATUS.RETURNED ? (
              <p className="ta-cell-sub">Returned to the candidate: {app.returnReason || 'awaiting an updated application.'}</p>
            ) : rejected ? (
              <p className="ta-cell-sub">Application was not taken forward{app.rejectReason ? `: ${app.rejectReason}` : '.'}</p>
            ) : (
                  <p className="ta-cell-sub">Approved — the candidate has moved forward to interviews.</p>
                )}
              </Card>
            ) : activeStep === 3 ? (
              <Card
                title="Pre-Offer Documents"
                action={docs.length > 0 && (() => {
                  const sm = summarizeDocuments(docs, new Set(docs.map((d) => d.document_requirements?.key)).size);
                  return <Tag tone={sm.ready ? 'green' : 'amber'}>{sm.ready ? 'All applicable requirements resolved' : `${sm.unresolved.length} to resolve`}</Tag>;
                })()}
              >
                <p className="ta-cell-sub" style={{ marginBottom: 14 }}>Review each requirement and approve it — or the candidate's reason for not providing it — to send it to HR for final sign-off.</p>
                {docs.length === 0 ? (
                  <p className="ta-cell-sub">No documents requested yet.</p>
                ) : (
                  <TADocumentReview docs={docs} onReload={reloadDocs} onView={viewDoc} onOpen={(d) => navigate(`/ta/candidates/${candidateId}/documents/${d.id}/verify`)} />
                )}
              </Card>
            ) : null}

          {activeStep === 2 && (
            <Card
              title="Step 2 · Interview"
              action={
                [APP_STATUS.INTERVIEW_PLANNING, APP_STATUS.INTERVIEW_IN_PROGRESS, APP_STATUS.INTERVIEW_PASSED].includes(app.status) && (
                  hrFinalRound ? (
                    <span className="ta-cell-sub">HR final round scheduled. No further rounds.</span>
                  ) : (
                    <Button
                      variant="ghost" icon="CalendarPlus" disabled={!!openRound}
                      title={openRound ? `Record Round ${openRound.round_number}'s outcome first.` : undefined}
                      onClick={() => setModal('schedule')}
                    >Schedule round</Button>
                  )
                )
              }
            >
              {rounds.length === 0 ? (
                <p className="ta-cell-sub">No round scheduled yet — use <b>Schedule round</b> to set up the first interview.</p>
              ) : (
                <div className="ta-stack">
                  {rounds.map((r) => {
                    const feedback = r.interview_feedback?.[0];
                    const panel = (r.interview_assignments || []).map((a) => a.interview_panelists?.name).filter(Boolean);
                    return (
                      <div className="ta-round" key={r.id}>
                        <div className="ta-round__head">
                          <span className="ta-cell-strong">Round {r.round_number} · {r.name}{r.is_hr_final ? ' (HR final)' : ''}</span>
                          {/* Candidate's one-time answer from the interview email (Accept / Decline / Reschedule). */}
                          <Tag tone={CANDIDATE_RESPONSE[r.candidate_response]?.tone || 'grey'}>
                            {CANDIDATE_RESPONSE[r.candidate_response]?.label || 'Not responded yet'}
                          </Tag>
                          {feedback ? (
                            <Tag tone={ROUND_DECISION_TONE[feedback.decision]}>{ROUND_DECISION_LABEL[feedback.decision]}</Tag>
                          ) : (
                            <Tag tone="blue">Scheduled</Tag>
                          )}
                        </div>
                        <div className="ta-cell-sub">
                          {formatDate(r.scheduled_at)} {new Date(r.scheduled_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        {panel.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                            <AvatarStack names={panel} size={24} />
                            <span className="ta-cell-sub">{panel.join(', ')}</span>
                          </div>
                        )}
                        <div className="ta-cell-sub" style={{ marginTop: 2 }}>
                          {r.meeting_type === 'in_person' ? (
                            <>In-Person{r.location ? ` · ${r.location}` : ''}{r.location_details ? ` — ${r.location_details}` : ''}</>
                          ) : (
                            <>Virtual{r.meeting_platform ? ` · ${PLATFORM_LABEL[r.meeting_platform] || r.meeting_platform}` : ''}</>
                          )}
                        </div>
                        {r.meeting_type !== 'in_person' && r.meeting_url && (
                          <div style={{ marginTop: 6 }}>
                            <a className="ta-btn ta-btn--ghost ta-btn--sm" href={r.meeting_url} target="_blank" rel="noreferrer">
                              <Icon name="Video" size={13} /> Join Meeting
                            </a>
                          </div>
                        )}
                        <div className="ta-cell-sub" style={{ marginTop: 6 }}>
                          {r.invitation?.status === 'sent' && <>Invitation sent to: {r.invitation.sentTo}</>}
                          {r.invitation?.status === 'failed' && (
                            <span style={{ color: 'var(--tag-red-fg)' }}>Invitation could not be sent to {r.invitation.sentTo}.</span>
                          )}
                          {r.invitation?.status === 'queued' && <>Sending invitation to: {r.invitation.sentTo}…</>}
                          {!r.invitation && <>No invitation sent yet.</>}
                          {r.invitation?.status !== 'sent' && (
                            <button
                              type="button" className="ta-link" style={{ marginLeft: 8 }}
                              disabled={resending === r.id} onClick={() => resendFor(r)}
                            >
                              {resending === r.id ? 'Sending invitation…' : 'Resend invitation'}
                            </button>
                          )}
                        </div>
                        {feedback && (
                          <div className="ta-cell-sub" style={{ marginTop: 4 }}>Remarks: {feedback.remarks}</div>
                        )}
                        {!feedback && r.candidate_response === 'declined' && (
                          <div className="ta-note ta-note--warn" style={{ marginTop: 8, flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                            <div>
                              <Icon name="AlertTriangle" size={14} />{' '}
                              {r.candidate_response_reason ? <>Candidate's reason: "{r.candidate_response_reason}"</> : 'No reason was given.'}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <Button
                                variant="ghost" icon="CalendarClock" disabled={app?.cooldownUntil && new Date(app.cooldownUntil) > new Date()}
                                title={app?.cooldownUntil && new Date(app.cooldownUntil) > new Date() ? 'This candidate is frozen — unfreeze before rescheduling.' : undefined}
                                onClick={() => setReschedulingRound(r)}
                              >Reschedule</Button>
                              <Button variant="ghost" icon="Snowflake" onClick={() => setModal('freeze')}>Freeze candidate (90 days)</Button>
                            </div>
                          </div>
                        )}
                        {!feedback && r.status === 'scheduled' && (
                          <div style={{ marginTop: 8 }}>
                            <Button variant="ghost" icon="ClipboardCheck" onClick={() => setFeedbackFor(r)}>Record feedback</Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {app.status === APP_STATUS.INTERVIEW_PASSED && (
                    <div style={{ marginTop: 4 }}>
                      <Button icon="ArrowRight" onClick={() => decide('request_documents', null, 'Pre-offer document checklist unlocked for the candidate.')}>
                        Proceed to document verification
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          {activeStep === 4 && (
            <Card className="ta-workflow-card" title={<WorkflowTitle step={4} label="Offer" />}>
              {OFFER_SENT_STAGE.includes(app.status) && offer ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Tag tone={OFFER_STATUS_TONE[offer.status]}>{OFFER_STATUS_LABEL[offer.status]}</Tag>
                    {offer.sent_at && <span className="ta-cell-sub">Sent {formatDate(offer.sent_at)}</span>}
                  </div>
                  <div className="ta-info">
                    <Info label="Designation" value={offer.designation} />
                    <Info label="Department" value={offer.department} />
                    <Info label="Location" value={offer.location} />
                    <Info label="Joining date" value={formatDate(offer.joining_date)} />
                  </div>
                  {offer.status === 'accepted' && (
                    <div className="ta-note ta-note--ok" style={{ marginTop: 12 }}>
                      <Icon name="CheckCircle2" size={15} /> Candidate accepted the offer.
                    </div>
                  )}
                  {['sent', 'viewed'].includes(offer.status) && (
                    <>
                      <p className="ta-cell-sub" style={{ margin: '12px 0' }}>
                        Once the candidate replies to your email accepting the offer, record it here.
                      </p>
                      <Button icon="CheckCircle2" onClick={doAcceptOffer} disabled={acceptingOffer}>
                        {acceptingOffer ? 'Recording…' : 'Mark offer accepted'}
                      </Button>
                    </>
                  )}
                </>
              ) : offerStatus?.offerReady ? (
                <>
                  <div className="ta-note ta-note--ok" style={{ marginBottom: 12 }}>
                    <Icon name="CheckCircle2" size={15} /> All required pre-offer documents have been verified by HR. Send the offer letter from your own email, then record it here.
                  </div>
                  <Button icon="FileCheck" onClick={() => setModal('offer')}>Record offer</Button>
                </>
              ) : (
                <>
                  <div className="ta-note ta-note--warn" style={{ marginBottom: 10, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Icon name="Lock" size={15} /> <strong>Offer locked</strong> — complete document verification first.
                    </div>
                  </div>
                  {offerStatus?.blockingReasons?.length > 0 && (
                    <ul className="ta-bullets">
                      {offerStatus.blockingReasons.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                  )}
                </>
              )}
            </Card>
          )}

      {/* ---------- Activity Timeline — a secondary, contextual panel, not a
          nav tile. Opened from the "Activity" button in the header; renders
          the same app.events this page already loads (getApplicationEvents)
          — no synthesized data, and reloading re-fetches rather than
          re-inserting, so refreshing never duplicates an entry. ---------- */}
      <Drawer open={activityOpen} onClose={() => setActivityOpen(false)} title="Activity Timeline">
        <p className="ta-cell-sub" style={{ marginBottom: 14 }}>What happened, when, and who did it.</p>
        {app.events.length === 0 ? (
          <p className="ta-cell-mute">No activity yet.</p>
        ) : (
          <>
            <ol className="ta-timeline">
              {(showAllAct ? app.events : app.events.slice(0, 8)).map((a) => (
                <li key={a.id}>
                  <span className="ta-timeline__dot"><Icon name="Check" size={9} /></span>
                  <div>
                    <div className="ta-cell-strong">{a.title}</div>
                    <div className="ta-cell-sub">{formatDate(a.at)} · {a.actor}</div>
                  </div>
                </li>
              ))}
            </ol>
            {app.events.length > 8 && (
              <button
                type="button"
                className={`ta-actmore${showAllAct ? ' is-open' : ''}`}
                onClick={() => setShowAllAct((v) => !v)}
              >
                {showAllAct ? 'Show less' : `Show all ${app.events.length}`}
                <Icon name="ChevronDown" size={14} />
              </button>
            )}
          </>
        )}
      </Drawer>

      <Drawer open={notesOpen} onClose={() => setNotesOpen(false)} title="Notes">
        <p className="ta-cell-sub" style={{ marginBottom: 14 }}>Internal notes for the team — the candidate never sees these.</p>
        <NotesPanel applicationId={candidateId} />
      </Drawer>

      <ReasonModal
        open={modal === 'return'} onClose={() => setModal(null)}
        title="Request an update" label="What does the candidate need to add or fix?" confirmLabel="Send request" tone="secondary"
        onSubmit={(reason) => { setModal(null); decide('request_update', reason, 'Update request sent to the candidate.'); }}
      />
      <ReasonModal
        open={modal === 'reject'} onClose={() => setModal(null)}
        title="Close application" label="Reason (internal)" confirmLabel="Close application" tone="danger"
        onSubmit={(reason) => { setModal(null); decide('close', reason, 'Application closed.'); }}
      />
      <ScheduleInterviewModal
        open={modal === 'schedule'} onClose={() => setModal(null)}
        roundNumber={rounds.length + 1} plannedRound={plannedRound} busy={busy} onSchedule={doSchedule}
        candidateEmail={p.email}
      />
      <InterviewFeedbackModal
        open={!!feedbackFor} onClose={() => setFeedbackFor(null)}
        round={feedbackFor} busy={busy} onSubmit={doFeedback}
      />
      <RescheduleInterviewModal
        open={!!reschedulingRound} onClose={() => setReschedulingRound(null)}
        round={reschedulingRound} busy={rescheduling} onReschedule={doReschedule}
      />
      <ReasonModal
        open={modal === 'freeze'} onClose={() => setModal(null)}
        title="Freeze candidate for 90 days" label="Why are you freezing this candidate?" confirmLabel={freezing ? 'Freezing…' : 'Freeze candidate'} tone="danger"
        onSubmit={doFreeze}
      />
      <Modal
        open={modal === 'offer'}
        onClose={() => { setModal(null); setAssignedRole(''); setAssignedRoleError(''); }}
        title="Mark offer as sent"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setModal(null); setAssignedRole(''); setAssignedRoleError(''); }}>Cancel</Button>
            <Button onClick={doSendOffer} disabled={busy}>{busy ? 'Saving…' : 'Mark offer as sent'}</Button>
          </>
        }
      >
        <p className="ta-cell-sub" style={{ marginBottom: 14 }}>
          Send the offer letter to {name} from your own email first, then confirm here — this just records that it went
          out. HR handles department, location, and joining date during onboarding.
        </p>
        <Field label="Assigned Role" required error={assignedRoleError}>
          <Input
            value={assignedRole}
            placeholder="e.g. Software Engineer"
            error={assignedRoleError}
            onChange={(e) => { setAssignedRole(e.target.value); if (assignedRoleError) setAssignedRoleError(''); }}
          />
        </Field>
      </Modal>
    </div>
  );
}
