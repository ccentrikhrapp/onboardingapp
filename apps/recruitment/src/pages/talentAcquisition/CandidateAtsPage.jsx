import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Card from '../../components/ta/Card.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { AtsAnalysisCard } from '../../components/ta/candidateProfile/ProfileWidgets.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';
import { listInterviewRounds } from '../../api/interviews.js';

export default function CandidateAtsPage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;
  const [rounds, setRounds] = useState([]);

  useEffect(() => {
    if (candidateId) listInterviewRounds(candidateId).then(setRounds).catch(() => setRounds([]));
  }, [candidateId]);

  return (
    <CandidateProfileLayout candidateId={candidateId} app={app} loading={w.loading} section="ATS Analysis">
      {app && (
        <Card title="ATS Analysis">
          <AtsAnalysisCard ats={app.atsScore} rounds={rounds} />
        </Card>
      )}
    </CandidateProfileLayout>
  );
}
