import { useNavigate } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import Card from '../kit/Card.jsx';
import Tag from '../kit/Tag.jsx';

/* Cross-page candidate-journey stage list, ported from TA's
   `RecruitmentStageList` (apps/recruitment/.../ProfileWidgets.jsx) —
   same vertical row/number-circle/Tag/chevron shape. TA's version only
   ever shows stages already reached inside one profile; this one spans
   three separate HR routes/records (application → onboarding case →
   employee), so a stage whose target record doesn't exist yet is
   rendered `locked` (non-clickable) instead of being omitted, so the
   whole Pre-Offer→Employee journey stays visible at every step. */
export default function HRStageNav({ stages }) {
  const navigate = useNavigate();
  return (
    <Card title="Candidate Journey">
      <div className="hr-stagelist">
        {stages.map((s, i) => {
          const locked = s.state === 'locked';
          const done = s.state === 'done';
          const tone = locked ? 'grey' : done ? 'green' : 'blue';
          const label = locked ? 'Not reached' : done ? 'Completed' : 'In Progress';
          return (
            <button
              key={s.key}
              type="button"
              className="hr-stagelist__row"
              disabled={locked}
              onClick={() => !locked && s.onClick && s.onClick()}
            >
              <span className="hr-stagelist__num">{done ? <Icon name="Check" size={13} /> : i + 1}</span>
              <span className="hr-stagelist__label">{s.label}</span>
              <Tag tone={tone}>{label}</Tag>
              {!locked && <Icon name="ChevronRight" size={15} />}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
