import Icon from '../common/Icon.jsx';

/* One dashboard KPI tile — premium glassmorphism gradient card, ported from
   the TA Portal's KpiCard (apps/recruitment/src/components/ta/KpiCard.jsx).
   `accent` picks one of the ported tone gradients (blue/green/maroon/orange/
   violet — violet extends TA's 4-tone set with TA's own lavender pastel, to
   cover HR's 5th KPI tone without inventing an off-system color). */
export default function KpiCard({ icon, label, value, note, meter, accent = 'blue', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  const pct = meter ? Math.max(0, Math.min(100, Math.round((meter.value / (meter.max || 1)) * 100))) : 0;

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`hr-kpi hr-kpi--${accent}${onClick ? ' hr-kpi--link' : ''}`}
      onClick={onClick}
    >
      <div className="hr-kpi__sheen" aria-hidden="true" />
      {accent === 'maroon' && (
        <>
          <span className="hr-kpi__hex hr-kpi__hex--a" aria-hidden="true" />
          <span className="hr-kpi__hex hr-kpi__hex--b" aria-hidden="true" />
        </>
      )}

      <div className="hr-kpi__head">
        <span className="hr-kpi__label">{label}</span>
        <span className="hr-kpi__icon"><Icon name={icon} size={16} /></span>
      </div>

      <div className="hr-kpi__value">{value}</div>

      {meter && (
        <div className="hr-kpi__bar">
          <span className="hr-kpi__bar-track"><span className="hr-kpi__bar-fill" style={{ width: `${pct}%` }} /></span>
          <span className="hr-kpi__bar-pct">{pct}%</span>
        </div>
      )}

      {note && <div className="hr-kpi__foot"><span className="hr-kpi__subnote">{note}</span></div>}
    </Tag>
  );
}
