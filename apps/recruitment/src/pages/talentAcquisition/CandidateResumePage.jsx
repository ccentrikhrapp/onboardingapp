import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Card from '../../components/ta/Card.jsx';
import Tag from '../../components/ta/Tag.jsx';
import ResumeViewer from '../../components/ta/ResumeViewer.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';
import { listApplicationDocuments } from '../../api/documents.js';

/* Resume preview/download (unchanged — same ResumeViewer as before) plus a
   read-only list of the other application documents. Reviewing/approving a
   document stays on the Documents stage page (that's a workflow action tied
   to a specific recruitment stage) — this page is just "what's on file". */
export default function CandidateResumePage() {
  const { candidateId } = useParams();
  const navigate = useNavigate();
  const w = useCandidateApp(candidateId);
  const { app } = w;
  const [docs, setDocs] = useState([]);

  useEffect(() => {
    if (candidateId) listApplicationDocuments(candidateId).then(setDocs).catch(() => setDocs([]));
  }, [candidateId]);

  return (
    <CandidateProfileLayout candidateId={candidateId} app={app} loading={w.loading} section="Resume & Documents">
      {app && (
        <>
          <Card title="Resume">
            <ResumeViewer resumePath={app.resumePath} resumeMeta={app.resumeMeta} />
          </Card>
          <div style={{ height: 14 }} />
          <Card title="Other Documents">
            {docs.length === 0 ? (
              <p className="ta-cell-mute">No other documents on file.</p>
            ) : (
              <div className="ta-stack">
                {docs.map((d) => (
                  <button
                    key={d.id} type="button" className="ta-stagelist__row"
                    onClick={() => navigate(`/ta/candidates/${candidateId}/documents/${d.id}/verify`)}
                  >
                    <Icon name="Files" size={16} />
                    <span className="ta-stagelist__label">{d.document_requirements?.name || 'Document'}</span>
                    <Tag tone="grey">{d.status}</Tag>
                    <Icon name="ChevronRight" size={15} />
                  </button>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </CandidateProfileLayout>
  );
}
