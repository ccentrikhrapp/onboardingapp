import { useState } from 'react';
import { useParams } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import Card from '../../components/ta/Card.jsx';
import CandidateProfileLayout from '../../components/ta/CandidateProfileLayout.jsx';
import { useCandidateApp } from '../../hooks/useCandidateWorkflow.js';
import { formatDate } from '../../utils/format.js';

const PAGE_SIZE = 25;

/* Full activity history. The list itself is exactly what getApplicationEvents
   already returned to useCandidateApp — RLS (application_events_select)
   already enforces that a plain TA only ever receives their own entries (plus
   system events); this page does no additional client-side filtering, nor
   should it — a client-side filter here would be security theatre, not
   security, since direct API access could bypass it. */
export default function CandidateActivityPage() {
  const { candidateId } = useParams();
  const w = useCandidateApp(candidateId);
  const { app } = w;
  const [visible, setVisible] = useState(PAGE_SIZE);

  const events = app ? [...(app.events || [])].reverse() : [];

  return (
    <CandidateProfileLayout
      candidateId={candidateId} app={app} loading={w.loading} section="Activity Timeline"
    >
      {app && (
        <Card title="Activity Timeline">
          {events.length === 0 ? (
            <p className="ta-cell-mute">No activity yet.</p>
          ) : (
            <>
              <ol className="ta-timeline">
                {events.slice(0, visible).map((a) => (
                  <li key={a.id}>
                    <span className="ta-timeline__dot"><Icon name="Check" size={9} /></span>
                    <div>
                      <div className="ta-cell-strong">{a.title}</div>
                      {a.description && <div className="ta-cell-sub">{a.description}</div>}
                      <div className="ta-cell-sub">{formatDate(a.at)} · {a.actor}</div>
                    </div>
                  </li>
                ))}
              </ol>
              {events.length > visible && (
                <button type="button" className="ta-actmore" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                  Show more ({events.length - visible} remaining) <Icon name="ChevronDown" size={14} />
                </button>
              )}
            </>
          )}
        </Card>
      )}
    </CandidateProfileLayout>
  );
}
