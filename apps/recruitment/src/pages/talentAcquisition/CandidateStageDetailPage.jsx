import { useParams, useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Card from '../../components/ta/Card.jsx';
import Button from '../../components/ta/Button.jsx';
import Tag from '../../components/ta/Tag.jsx';
import AvatarStack from '../../components/ta/AvatarStack.jsx';
import ReasonModal from '../../components/workflow/ReasonModal.jsx';
import ScheduleInterviewModal from '../../components/workflow/ScheduleInterviewModal.jsx';
import RescheduleInterviewModal from '../../components/workflow/RescheduleInterviewModal.jsx';
import InterviewFeedbackModal from '../../components/workflow/InterviewFeedbackModal.jsx';
import { Modal } from '../../components/common/Modal.jsx';
import { Field, Input } from '../../components/ta/Field.jsx';
import TADocumentReview from '../../components/ta/TADocumentReview.jsx';
import { summarizeDocuments } from '../../utils/documentRules.js';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { FullResumeCard } from '../../components/ta/candidateProfile/ProfileWidgets.jsx';
import { useCandidateWorkflow, IN_REVIEW, OFFER_SENT_STAGE } from '../../hooks/useCandidateWorkflow.js';
import { APP_STATUS, PIPELINE_STAGES, stageIndexForStatus } from '../../constants/statuses.js';
import { formatDate } from '../../utils/format.js';

const IN_INTERVIEW = [
  APP_STATUS.INTERVIEW_PLANNING, APP_STATUS.INTERVIEW_IN_PROGRESS,
  APP_STATUS.INTERVIEW_PASSED, APP_STATUS.INTERVIEW_FAILED,
];
const CANDIDATE_RESPONSE = {
  accepted: { label: 'Candidate: Accepted', tone: 'green' },
  declined: { label: 'Candidate: Declined', tone: 'red' },
};
const ROUND_DECISION_LABEL = { advance: 'Advance', further_review: 'Further Review', not_progressing: 'Not Moving Forward' };
const ROUND_DECISION_TONE = { advance: 'green', further_review: 'amber', not_progressing: 'red' };
const OFFER_STATUS_LABEL = { draft: 'Draft', sent: 'Sent', viewed: 'Viewed', accepted: 'Accepted', declined: 'Declined', expired: 'Expired' };
const OFFER_STATUS_TONE = { draft: 'grey', sent: 'blue', viewed: 'blue', accepted: 'green', declined: 'red', expired: 'grey' };
const PLATFORM_LABEL = { teams: 'Microsoft Teams', google_meet: 'Google Meet' };

function Info({ label, value }) {
  return (
    <div className="ta-info__item">
      <span className="ta-info__label">{label}</span>
      <span className="ta-info__value">{value || '—'}</span>
    </div>
  );
}

/* application/ta_review both show the same "application review" action
   card — identical to what step 1 showed before this page existed, since
   there's one real action regardless of which of the two sub-statuses the
   candidate is actually in. interview -> step 2, documents -> step 3,
   offer -> step 4. onboarding_verification/onboarding are HR-owned once a
   candidate gets there — nothing for a TA to action in this app. */
const STAGE_GROUP = {
  application: 'application', ta_review: 'application',
  interview: 'interview', documents: 'documents', offer: 'offer',
  onboarding_verification: 'hr', onboarding: 'hr',
};

export default function CandidateStageDetailPage() {
  const { candidateId, stageKey } = useParams();
  const navigate = useNavigate();
  const w = useCandidateWorkflow(candidateId);
  const { app } = w;

  const stage = PIPELINE_STAGES.find((s) => s.key === stageKey);
  const group = STAGE_GROUP[stageKey];

  if (!w.loading && app && !stage) {
    return (
      <CandidateProfileLayout candidateId={candidateId} app={app} loading={false} section="Stage not found">
        <Card title="Unknown stage">
          <p className="ta-cell-sub">That recruitment stage doesn't exist. <button type="button" className="ta-link" onClick={() => navigate(`/ta/candidates/${candidateId}`)}>Back to profile</button></p>
        </Card>
      </CandidateProfileLayout>
    );
  }

  const rejected = app?.status === APP_STATUS.REJECTED;
  const nextStage = app ? PIPELINE_STAGES[stageIndexForStatus(app.status) + 1] : null;
  const advanceLabel = nextStage ? `Proceed to ${nextStage.label}` : 'Mark as Hired';

  return (
    <CandidateProfileLayout
      candidateId={candidateId} app={app} loading={w.loading} section={stage?.label}
    >
      {app && stage && (
        <>
          <Card bodyStyle={{ padding: '12px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Icon name="ClipboardList" size={16} />
              <strong className="ta-cell-strong" style={{ fontSize: 15 }}>
                Step {stageIndexForStatus(app.status) >= 0 ? PIPELINE_STAGES.findIndex((s) => s.key === stageKey) + 1 : '—'} · {stage.label}
              </strong>
              <Tag tone={rejected && stageKey === STAGE_GROUP.application ? 'red' : 'grey'}>{app.status}</Tag>
            </div>
          </Card>
          <div style={{ height: 14 }} />

          {group === 'application' && (
            <Card className="ta-workflow-card" title="Application Review">
              {IN_REVIEW.includes(app.status) ? (
                <>
                  <p className="ta-cell-sub" style={{ marginBottom: 12 }}>
                    Check the profile against the role, then take the candidate forward to interviews or send the application back.
                  </p>
                  <div className="ta-btnrow">
                    <Button className="ta-btn--gradient" icon="ArrowRight" disabled={w.busy} onClick={() => w.decide('advance', null, 'Candidate advanced to the interview stage.')}>{advanceLabel}</Button>
                    <Button variant="ghost" icon="RotateCcw" disabled={w.busy} onClick={() => w.setModal('return')}>Request update</Button>
                    <Button variant="ghost" icon="XCircle" disabled={w.busy} onClick={() => w.setModal('reject')}>Close application</Button>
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
          )}

          {group === 'application' && (
            <>
              <div style={{ height: 14 }} />
              <FullResumeCard app={app} />
            </>
          )}

          {group === 'interview' && (
            <Card
              title="Interview Rounds"
              action={
                IN_INTERVIEW.slice(0, 3).includes(app.status) && (
                  w.hrFinalRound ? (
                    <span className="ta-cell-sub">HR final round scheduled. No further rounds.</span>
                  ) : (
                    <Button
                      variant="ghost" icon="CalendarPlus" disabled={!!w.openRound}
                      title={w.openRound ? `Record Round ${w.openRound.round_number}'s outcome first.` : undefined}
                      onClick={() => w.setModal('schedule')}
                    >Schedule round</Button>
                  )
                )
              }
            >
              {w.rounds.length === 0 ? (
                <p className="ta-cell-sub">No round scheduled yet — use <b>Schedule round</b> to set up the first interview.</p>
              ) : (
                <div className="ta-stack">
                  {w.rounds.map((r) => {
                    const feedback = r.interview_feedback?.[0];
                    const panel = (r.interview_assignments || []).map((a) => a.interview_panelists?.name).filter(Boolean);
                    return (
                      <div className="ta-round" key={r.id}>
                        <div className="ta-round__head">
                          <span className="ta-cell-strong">Round {r.round_number} · {r.name}{r.is_hr_final ? ' (HR final)' : ''}</span>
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
                              disabled={w.resending === r.id} onClick={() => w.resendFor(r)}
                            >
                              {w.resending === r.id ? 'Sending invitation…' : 'Resend invitation'}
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
                                onClick={() => w.setReschedulingRound(r)}
                              >Reschedule</Button>
                              <Button variant="ghost" icon="Snowflake" onClick={() => w.setModal('freeze')}>Freeze candidate (90 days)</Button>
                            </div>
                          </div>
                        )}
                        {!feedback && r.status === 'scheduled' && (
                          <div style={{ marginTop: 8 }}>
                            <Button variant="ghost" icon="ClipboardCheck" onClick={() => w.setFeedbackFor(r)}>Record feedback</Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {app.status === APP_STATUS.INTERVIEW_PASSED && (
                    <div style={{ marginTop: 4 }}>
                      <Button icon="ArrowRight" onClick={() => w.decide('request_documents', null, 'Pre-offer document checklist unlocked for the candidate.')}>
                        Proceed to document verification
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          {group === 'documents' && (
            <Card
              title="Pre-Offer Documents"
              action={w.docs.length > 0 && (() => {
                const sm = summarizeDocuments(w.docs, new Set(w.docs.map((d) => d.document_requirements?.key)).size);
                return <Tag tone={sm.ready ? 'green' : 'amber'}>{sm.ready ? 'All applicable requirements resolved' : `${sm.unresolved.length} to resolve`}</Tag>;
              })()}
            >
              <p className="ta-cell-sub" style={{ marginBottom: 14 }}>Review each requirement and approve it — or the candidate's reason for not providing it — to send it to HR for final sign-off.</p>
              {w.docs.length === 0 ? (
                <p className="ta-cell-sub">No documents requested yet.</p>
              ) : (
                <TADocumentReview
                  docs={w.docs} onReload={w.reloadDocs}
                  onView={(d, file) => navigate(`/ta/candidates/${candidateId}/documents/${d.id}/verify${file?.slot ? `?slot=${encodeURIComponent(file.slot)}` : ''}`)}
                  onOpen={(d) => navigate(`/ta/candidates/${candidateId}/documents/${d.id}/verify`)}
                />
              )}
            </Card>
          )}

          {group === 'offer' && (
            <Card className="ta-workflow-card" title="Offer">
              {OFFER_SENT_STAGE.includes(app.status) && w.offer ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Tag tone={OFFER_STATUS_TONE[w.offer.status]}>{OFFER_STATUS_LABEL[w.offer.status]}</Tag>
                    {w.offer.sent_at && <span className="ta-cell-sub">Sent {formatDate(w.offer.sent_at)}</span>}
                  </div>
                  <div className="ta-info">
                    <Info label="Designation" value={w.offer.designation} />
                    <Info label="Department" value={w.offer.department} />
                    <Info label="Location" value={w.offer.location} />
                    <Info label="Joining date" value={formatDate(w.offer.joining_date)} />
                  </div>
                  {w.offer.status === 'accepted' && (
                    <div className="ta-note ta-note--ok" style={{ marginTop: 12 }}>
                      <Icon name="CheckCircle2" size={15} /> Candidate accepted the offer.
                    </div>
                  )}
                  {['sent', 'viewed'].includes(w.offer.status) && (
                    <>
                      <p className="ta-cell-sub" style={{ margin: '12px 0' }}>
                        Once the candidate replies to your email accepting the offer, record it here.
                      </p>
                      <Button icon="CheckCircle2" onClick={w.doAcceptOffer} disabled={w.acceptingOffer}>
                        {w.acceptingOffer ? 'Recording…' : 'Mark offer accepted'}
                      </Button>
                    </>
                  )}
                </>
              ) : w.offerStatus?.offerReady ? (
                <>
                  <div className="ta-note ta-note--ok" style={{ marginBottom: 12 }}>
                    <Icon name="CheckCircle2" size={15} /> All required pre-offer documents have been verified by HR. Send the offer letter from your own email, then record it here.
                  </div>
                  <Button icon="FileCheck" onClick={() => w.setModal('offer')}>Record offer</Button>
                </>
              ) : (
                <>
                  <div className="ta-note ta-note--warn" style={{ marginBottom: 10, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Icon name="Lock" size={15} /> <strong>Offer locked</strong> — complete document verification first.
                    </div>
                  </div>
                  {w.offerStatus?.blockingReasons?.length > 0 && (
                    <ul className="ta-bullets">
                      {w.offerStatus.blockingReasons.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                  )}
                </>
              )}
            </Card>
          )}

          {group === 'hr' && (
            <Card title={stage.label}>
              <p className="ta-cell-sub">
                This stage is handled by HR's onboarding process in the HR application, not here. Once the candidate reaches it, HR takes over verification and conversion to employee.
              </p>
            </Card>
          )}

          <ReasonModal
            open={w.modal === 'return'} onClose={() => w.setModal(null)}
            title="Request an update" label="What does the candidate need to add or fix?" confirmLabel="Send request" tone="secondary"
            onSubmit={(reason) => { w.setModal(null); w.decide('request_update', reason, 'Update request sent to the candidate.'); }}
          />
          <ReasonModal
            open={w.modal === 'reject'} onClose={() => w.setModal(null)}
            title="Close application" label="Reason (internal)" confirmLabel="Close application" tone="danger"
            onSubmit={(reason) => { w.setModal(null); w.decide('close', reason, 'Application closed.'); }}
          />
          <ScheduleInterviewModal
            open={w.modal === 'schedule'} onClose={() => w.setModal(null)}
            roundNumber={w.rounds.length + 1} plannedRound={w.plannedRound} busy={w.busy} onSchedule={w.doSchedule}
            candidateEmail={app.personal.email}
          />
          <InterviewFeedbackModal
            open={!!w.feedbackFor} onClose={() => w.setFeedbackFor(null)}
            round={w.feedbackFor} busy={w.busy} onSubmit={w.doFeedback}
          />
          <RescheduleInterviewModal
            open={!!w.reschedulingRound} onClose={() => w.setReschedulingRound(null)}
            round={w.reschedulingRound} busy={w.rescheduling} onReschedule={w.doReschedule}
          />
          <ReasonModal
            open={w.modal === 'freeze'} onClose={() => w.setModal(null)}
            title="Freeze candidate for 90 days" label="Why are you freezing this candidate?" confirmLabel={w.freezing ? 'Freezing…' : 'Freeze candidate'} tone="danger"
            onSubmit={w.doFreeze}
          />
          <Modal
            open={w.modal === 'offer'}
            onClose={() => { w.setModal(null); w.setAssignedRole(''); w.setAssignedRoleError(''); }}
            title="Mark offer as sent"
            footer={
              <>
                <Button variant="ghost" onClick={() => { w.setModal(null); w.setAssignedRole(''); w.setAssignedRoleError(''); }}>Cancel</Button>
                <Button onClick={w.doSendOffer} disabled={w.busy}>{w.busy ? 'Saving…' : 'Mark offer as sent'}</Button>
              </>
            }
          >
            <p className="ta-cell-sub" style={{ marginBottom: 14 }}>
              Send the offer letter from your own email first, then confirm here — this just records that it went
              out. HR handles department, location, and joining date during onboarding.
            </p>
            <Field label="Assigned Role" required error={w.assignedRoleError}>
              <Input
                value={w.assignedRole}
                placeholder="e.g. Software Engineer"
                error={w.assignedRoleError}
                onChange={(e) => { w.setAssignedRole(e.target.value); if (w.assignedRoleError) w.setAssignedRoleError(''); }}
              />
            </Field>
          </Modal>
        </>
      )}
    </CandidateProfileLayout>
  );
}
