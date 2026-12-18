import Icon from '../common/Icon.jsx';

/* Page-title band: title / back-link / search. Account tools (notifications,
   profile) live in HRTopNav above this, not here — mirrors TA's
   TATopbar/TATopNav3 split. */
export default function HRTopbar({ head }) {
  if (!head?.title && !head?.subtitle && !head?.search && !head?.backTo && !head?.action) return null;
  return (
    <header className="hr-topbar">
      <div className="hr-topbar__head">
        {head?.backTo && (
          <button className="hr-topbar__back" onClick={head.onBack}>
            <Icon name="ArrowLeft" size={13} /> {head.backLabel || 'Back'}
          </button>
        )}
        {head?.title && <h1 className="hr-topbar__title">{head.title}</h1>}
        {head?.subtitle && <p className="hr-topbar__sub">{head.subtitle}</p>}
      </div>

      {head?.search && <div className="global-search">{head.search}</div>}
      {head?.action && <div style={{ marginLeft: 'auto' }}>{head.action}</div>}
    </header>
  );
}
