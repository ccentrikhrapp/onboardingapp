import { useParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Card from '../../components/ta/Card.jsx';
import Button from '../../components/ta/Button.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import {
  ProfileHeader, CurrentStageCard, RecruitmentStageList, FullResumeCard,
} from '../../components/ta/candidateProfile/ProfileWidgets.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';

/* Candidate profile overview — the central hub. Everything a TA needs to
   understand an application at a glance (identity, ATS, summary facts,
   current stage, activity) lives here; everything else (full stage detail,
   full activity, contact/experience/resume/notes/ATS) is one click away on
   its own page — see src/routes/AppRoutes.jsx for the sub-routes and
   src/hooks/useCandidateWorkflow.js for the shared data/actions. */
export default function TACandidateDetailPage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;

  return (
    <CandidateProfileLayout
      candidateId={candidateId} app={app} loading={w.loading}
      prevId={w.prevId} nextId={w.nextId} queueIndex={w.queueIndex} queueLength={w.queue?.length}
    >
      {app && (
        <>
          <ProfileHeader
            candidateId={candidateId} app={app} isAdminTier={w.isAdminTier} tas={w.tas}
            assignTo={w.assignTo} setAssignTo={w.setAssignTo} assigning={w.assigning} onAssign={w.doAssign}
          />
          <div style={{ height: 14 }} />

          {app.status === 'DRAFT' && app.rawSource === 'ta_sourced' ? (
            <Card title="Candidate verification">
              <div className="ta-note ta-note--warn" style={{ marginBottom: 12 }}>
                <Icon name="Clock3" size={15} /> Awaiting candidate verification — {app.candidateEmail} has not confirmed this application yet.
              </div>
              <p className="ta-cell-sub" style={{ marginBottom: 12 }}>
                This candidate was created from an uploaded resume. Once they open the verification link, review and confirm their details, it will enter the normal recruitment pipeline.
              </p>
              <Button icon="Send" disabled={w.resendingVerification} onClick={w.resendVerification}>
                {w.resendingVerification ? 'Sending…' : 'Resend Verification Link'}
              </Button>
            </Card>
          ) : (
            <>
              <CurrentStageCard candidateId={candidateId} app={app} />
              <div style={{ height: 14 }} />
              <div className="ta-candidateinfo">
                <RecruitmentStageList candidateId={candidateId} app={app} />
                <div className="ta-candidateinfo__side">
                  <FullResumeCard app={app} />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </CandidateProfileLayout>
  );
}
