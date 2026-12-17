/* One dashboard KPI tile — premium glassmorphism gradient card, ported
   structurally identical to the TA Portal's KpiCard (sheen + label + value +
   optional note only — no icon row, no progress-meter row: those added
   height TA's own tile doesn't carry at its 118px min-height budget).
   `accent` picks one of the ported tone gradients (blue/green/maroon/orange/
   violet — violet extends TA's 4-tone set with TA's own lavender pastel, to
   cover HR's 5th KPI tone without inventing an off-system color).
   `meter`, if given, is folded into the note line as plain text (e.g.
   "68% · pre-offer documents to review") rather than a visual bar, so the
   underlying progress info survives without adding a row TA's tile lacks. */
export default function KpiCard({ label, value, note, meter, accent = 'blue', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  const pct = meter ? Math.max(0, Math.min(100, Math.round((meter.value / (meter.max || 1)) * 100))) : null;
  const fullNote = pct === null ? note : (note ? `${pct}% · ${note}` : `${pct}%`);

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

      <div className="hr-kpi__content">
        <div className="hr-kpi__label">{label}</div>
        <div className="hr-kpi__value">{value}</div>
        {fullNote && <div className="hr-kpi__note">{fullNote}</div>}
      </div>
    </Tag>
  );
}
