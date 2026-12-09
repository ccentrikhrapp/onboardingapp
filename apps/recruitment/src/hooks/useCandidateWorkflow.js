import { useEffect, useState } from 'react';
import {
  getApplication, getApplicationEvents, decideApplication, startReview as startReviewApi,
  resendTaCandidateVerification, assignApplications, listApplications,
} from '../api/applications.js';
import {
  listInterviewRounds, scheduleInterview, recordInterviewFeedback,
  resendInterviewInvitation, rescheduleInterviewRound, freezeCandidate,
} from '../api/interviews.js';
import { getOfferStatus, getOffer, sendOffer, acceptOffer } from '../api/offers.js';
import { listApplicationDocuments } from '../api/documents.js';
import { applicationFromDb } from '../api/mappers.js';
import { listTAs } from '../api/staff.js';
import { useToast } from '../context/ToastContext.jsx';
import { useApp } from '../context/AppContext.jsx';
import { APP_STATUS, PIPELINE_STAGES, stageIndexForStatus } from '../constants/statuses.js';

const IN_INTERVIEW = [
  APP_STATUS.INTERVIEW_PLANNING, APP_STATUS.INTERVIEW_IN_PROGRESS,
  APP_STATUS.INTERVIEW_PASSED, APP_STATUS.INTERVIEW_FAILED,
];
export const OFFER_SENT_STAGE = [APP_STATUS.OFFER_ISSUED, APP_STATUS.OFFER_VIEWED, APP_STATUS.OFFER_ACCEPTED, APP_STATUS.OFFER_DECLINED, APP_STATUS.OFFER_EXPIRED];
export const IN_REVIEW = [APP_STATUS.SUBMITTED, APP_STATUS.TA_REVIEW];

/* Which numbered pipeline stage-group a status belongs to. */
export function pipelineStepForStatus(status) {
  if (IN_INTERVIEW.includes(status)) return 'interview';
  if (status === APP_STATUS.DOC_VERIFICATION || status === APP_STATUS.DOCS_REQUESTED) return 'documents';
  if (status === APP_STATUS.DOCS_VERIFIED || OFFER_SENT_STAGE.includes(status) || status === APP_STATUS.OFFER_DRAFT) return 'offer';
  return 'application';
}

// Every document on an application fires its own event (one per upload, one
// per TA/HR decision) — with a 16-document pre-offer checklist that's up to
// 32 routine entries burying the handful that actually matter. These titles
// are the "nothing to see here" outcomes (uploaded, approved/verified, N/A)
// — collapsed into one summary line. A correction request, rejection, or a
// document never provided is exactly what a TA should notice, so those keep
// their own entry untouched.
const ROUTINE_DOC_TITLES = new Set([
  'Document Uploaded',
  'Document Approved by TA',
  'Onboarding Document Uploaded',
  'Onboarding Document Verified',
  'Marked Not Applicable',
]);

function collapseRoutineDocumentEvents(events) {
  const routine = events.filter((e) => ROUTINE_DOC_TITLES.has(e.title));
  if (routine.length <= 1) return events; // one or none — nothing to collapse
  const kept = events.filter((e) => !ROUTINE_DOC_TITLES.has(e.title));
  const uploaded = routine.filter((e) => /uploaded/i.test(e.title)).length;
  const verified = routine.filter((e) => /approved|verified/i.test(e.title)).length;
  const na = routine.filter((e) => /not applicable/i.test(e.title)).length;
  const parts = [
    uploaded && `${uploaded} uploaded`,
    verified && `${verified} verified`,
    na && `${na} marked not applicable`,
  ].filter(Boolean);
  const latest = routine[routine.length - 1]; // events arrive oldest-first
  const summary = {
    id: 'doc-summary', title: 'Documents reviewed', description: parts.join(', '), at: latest.at, actor: 'Multiple',
  };
  return [...kept, summary].sort((x, y) => new Date(x.at) - new Date(y.at));
}

/* Database application + timeline -> the shape every candidate-profile page
   renders. */
function adaptRemote(a, events) {
  if (!a) return null;
  return {
    id: a.id,
    candidateId: a.code,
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
    events: collapseRoutineDocumentEvents((events || []).map((e) => ({
      id: e.id, title: e.title, description: e.description, at: e.created_at, actor: e.actor_label || 'System',
    }))),
  };
}

/* Lightweight base: just the application itself, plus the few actions that
   belong on every page (reassign, resend verification), queue nav, and
   role. Used by the overview page and every sub-page that doesn't need the
   full interview/document/offer workflow state (contact, experience,
   resume, notes, ATS, activity, and the stage detail page's own header). */
export function useCandidateApp(candidateId) {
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

  const [queue, setQueue] = useState(null);
  useEffect(() => {
    listApplications()
      .then((list) => setQueue((list || []).map((r) => r.id)))
      .catch(() => setQueue([]));
  }, []);
  const queueIndex = queue ? queue.indexOf(candidateId) : -1;
  const prevId = queue && queueIndex > 0 ? queue[queueIndex - 1] : null;
  const nextId = queue && queueIndex >= 0 && queueIndex < queue.length - 1 ? queue[queueIndex + 1] : null;

  const [resendingVerification, setResendingVerification] = useState(false);
  const resendVerification = async () => {
    if (!app) return;
    setResendingVerification(true);
    try {
      const result = await resendTaCandidateVerification(app.id);
      if (result.emailStatus === 'sent') toast.success(`Verification link sent to ${result.candidateEmail}.`);
      else toast.error('Unable to send the verification link. Please try again.');
      reloadRemote();
    } catch (e) {
      toast.error(e.message || 'Unable to send the verification link. Please try again.');
    } finally {
      setResendingVerification(false);
    }
  };

  const doAssign = async () => {
    if (!assignTo || !app) return;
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

  const currentStageKey = app ? PIPELINE_STAGES[Math.max(0, stageIndexForStatus(app.status))]?.key : null;

  return {
    loading: remote.loading, app, reloadRemote,
    isAdminTier, tas, assignTo, setAssignTo, assigning, doAssign,
    queue, queueIndex, prevId, nextId,
    resendVerification, resendingVerification,
    currentStageKey,
  };
}

/* Everything the stage-detail page needs on top of the base: interview
   rounds, documents, offer, and every mutating action for those. */
export function useCandidateWorkflow(candidateId) {
  const toast = useToast();
  const base = useCandidateApp(candidateId);
  const { app, reloadRemote } = base;

  const [modal, setModal] = useState(null); // 'return' | 'reject' | 'schedule' | 'freeze' | 'offer'
  const [reschedulingRound, setReschedulingRound] = useState(null);
  const [rescheduling, setRescheduling] = useState(false);
  const [freezing, setFreezing] = useState(false);
  const [rounds, setRounds] = useState([]);
  const hrFinalRound = rounds.find((r) => r.is_hr_final);
  const openRound = rounds.find((r) => r.status === 'scheduled');
  const plan = app?.interviewPlan ?? null;
  const nextSlot = rounds.length + 1;
  const plannedRound = plan
    ? nextSlot <= plan.length
      ? { name: plan[nextSlot - 1], isHr: false }
      : { name: 'HR Final Interview', isHr: true }
    : null;
  const [feedbackFor, setFeedbackFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(null);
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

  const decide = async (action, reason, msg) => {
    if (busy || !app) return;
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

  const doSchedule = async (payload) => {
    if (!app) return;
    setBusy(true);
    try {
      const result = await scheduleInterview({ applicationId: app.id, ...payload });
      setModal(null);
      if (result.emailStatus === 'queued') {
        toast.success(`Interview scheduled. The invitation is being sent to ${result.candidateEmail}.`);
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
      if (result.emailStatus === 'sent') toast.success(`Invitation sent successfully to ${result.candidateEmail}.`);
      else toast.error('Unable to send invitation. Please try again.');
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

  const doSendOffer = async () => {
    if (!assignedRole.trim()) {
      setAssignedRoleError('Assigned Role is required.');
      return;
    }
    if (!app) return;
    setBusy(true);
    try {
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
    if (!feedbackFor) return;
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

  return {
    ...base,
    modal, setModal, reschedulingRound, setReschedulingRound, rescheduling,
    freezing, rounds, hrFinalRound, openRound, plannedRound,
    feedbackFor, setFeedbackFor, busy, resending,
    offerStatus, offer, docs, reloadDocs, acceptingOffer,
    assignedRole, setAssignedRole, assignedRoleError, setAssignedRoleError,
    decide, doSchedule, resendFor, doReschedule, doFreeze,
    doSendOffer, doAcceptOffer, doFeedback,
  };
}
