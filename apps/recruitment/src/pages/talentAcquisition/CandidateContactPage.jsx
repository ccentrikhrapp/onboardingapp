import { useParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Card from '../../components/ta/Card.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';
import { formatDate } from '../../utils/format.js';

function Info({ label, value }) {
  return (
    <div className="ta-info__item">
      <span className="ta-info__label">{label}</span>
      <span className="ta-info__value">{value || '—'}</span>
    </div>
  );
}

export default function CandidateContactPage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;
  const p = app?.personal || {};

  return (
    <CandidateProfileLayout candidateId={candidateId} app={app} loading={w.loading} section="Contact & Profile">
      {app && (
        <Card title="Contact & Profile">
          <div className="ta-info">
            <Info label="Email" value={p.email} />
            <Info label="Mobile" value={p.mobile} />
            <Info label="Current location" value={p.currentLocation} />
            <Info label="Preferred location" value={p.preferredLocation} />
            <Info label="Gender" value={p.gender} />
            <Info label="Date of birth" value={p.dob ? formatDate(p.dob) : null} />
            <Info label="Address" value={[p.address?.line1, p.address?.city, p.address?.state].filter(Boolean).join(', ') || null} />
          </div>
          {p.email && (
            <a className="ta-btn ta-btn--ghost" href={`mailto:${p.email}`} style={{ marginTop: 16 }}>
              <Icon name="Mail" size={15} /> Mail to
            </a>
          )}
        </Card>
      )}
    </CandidateProfileLayout>
  );
}
