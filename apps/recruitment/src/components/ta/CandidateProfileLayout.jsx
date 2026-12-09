import { useNavigate } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import TAHeader from './TAHeader.jsx';
import EmptyState from './EmptyState.jsx';
import Button from './Button.jsx';

/* Shared shell for the candidate profile overview and every sub-page
   (stage detail, activity, contact, experience, resume, notes, ATS) — same
   breadcrumb + back-to-profile + candidate queue nav wherever you are, so a
   sub-page never feels like an orphaned screen cut loose from the candidate
   it belongs to. */
export default function CandidateProfileLayout({
  candidateId, app, loading, section, prevId, nextId, queueIndex, queueLength, children,
}) {
  const navigate = useNavigate();

  if (loading) {
    return (
      <div>
        <TAHeader />
        <div className="cx-loading" style={{ padding: 48 }}>Loading candidate…</div>
      </div>
    );
  }

  if (!app) {
    return (
      <div>
        <TAHeader />
        <EmptyState icon="UserX" title="Candidate not found" message="This candidate may have been removed."
          action={<Button variant="ghost" onClick={() => navigate('/ta/candidates')}>Back to candidates</Button>} />
      </div>
    );
  }

  const name = `${app.personal.firstName || ''} ${app.personal.lastName || ''}`.trim() || 'Candidate';
  const isOverview = !section;

  return (
    <div>
      <TAHeader />

      <div className="ta-candnav">
        <button
          type="button"
          className="ta-topbar__back"
          onClick={() => (isOverview ? navigate('/ta/candidates') : navigate(`/ta/candidates/${candidateId}`))}
        >
          <Icon name="ArrowLeft" size={13} /> {isOverview ? 'Candidates' : 'Profile'}
        </button>
        <span className="ta-candnav__crumb">
          {isOverview ? `/ Candidate Profile` : `/ ${name} / ${section}`}
        </span>
        {isOverview && queueIndex >= 0 && (
          <>
            <span className="ta-candnav__pos">{queueIndex + 1} of {queueLength} candidates</span>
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

      {children}
    </div>
  );
}
