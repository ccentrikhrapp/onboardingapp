import Icon from '../common/Icon.jsx';

/* Onboarding lifecycle funnel — horizontal bars, one per phase, each in its
   own flat colour drawn from the shared tag-tone tokens (the same palette
   TA's PipelineBars uses via `--tag-${tone}-fg`). Bar length is the phase's
   share of all cases. The flagged phase turns amber.
   `stages` = [{ label, count, pct, attention, onClick }]. */
const BAR_TONES = ['blue', 'violet', 'teal', 'green', 'grey'];

export default function LifecycleFunnel({ stages }) {
  return (
    <div className="hr-lcf">
      {stages.map((s, i) => {
        const tone = BAR_TONES[i] || BAR_TONES[BAR_TONES.length - 1];
        return (
          <button
            key={s.label}
            type="button"
            className={`hr-lcf__row${s.attention ? ' is-attn' : ''}`}
            onClick={s.onClick}
            title={`View ${s.label} — ${s.count}`}
          >
            <span className="hr-lcf__head">
              <span className="hr-lcf__label">
                {s.attention && <Icon name="AlertTriangle" size={11} />}
                {s.label}
              </span>
              <span className="hr-lcf__count">{s.count}</span>
            </span>
            <span className="hr-lcf__track">
              <span
                className="hr-lcf__bar"
                style={{ width: `${Math.max(s.pct, 7)}%`, background: s.attention ? undefined : `var(--tag-${tone}-fg)` }}
              >
                <span className="hr-lcf__pct">{s.pct}%</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
