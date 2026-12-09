import { useParams } from 'react-router-dom';
import Card from '../../components/ta/Card.jsx';
import NotesPanel from '../../components/ta/NotesPanel.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';

export default function CandidateNotesPage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;

  return (
    <CandidateProfileLayout candidateId={candidateId} app={app} loading={w.loading} section="Remarks & Notes">
      {app && (
        <Card title="Remarks & Notes">
          <NotesPanel applicationId={candidateId} />
        </Card>
      )}
    </CandidateProfileLayout>
  );
}
