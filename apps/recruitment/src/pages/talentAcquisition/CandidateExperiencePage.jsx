import { useParams } from 'react-router-dom';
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

export default function CandidateExperiencePage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;
  const pr = app?.professional || {};

  return (
    <CandidateProfileLayout candidateId={candidateId} app={app} loading={w.loading} section="Experience & Education">
      {app && (
        <Card title="Experience & Education">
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
        </Card>
      )}
    </CandidateProfileLayout>
  );
}
