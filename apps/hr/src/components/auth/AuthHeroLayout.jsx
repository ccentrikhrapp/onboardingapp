import Icon from '../common/Icon.jsx';
import ariseLogo from '../../assets/arise-logo.png';

/**
 * The two-pane sign-in shell — ported structure/markup from the recruitment
 * app's TA sign-in (apps/recruitment/src/pages/TALoginPage.jsx, styled by
 * recruiter-auth.css's `.rsx-*` classes): a static soft-blue-gradient brand
 * panel with a plain journey icon row, beside a white form panel. No
 * animated blobs/floating cards — those were HR-only additions that made
 * this page a different implementation from TA's instead of the same one
 * restyled, which is what the ARISE design-system port calls for.
 */
export default function AuthHeroLayout({
  title, // JSX — the big pitch heading
  subtitle,
  journey, // [{ label, icon }]
  tags, // small caption under the journey row
  panelTitle,
  panelLede,
  error,
  notConfigured,
  configured,
  signing,
  authLoading,
  onGoogleClick,
  footer,
  crossLink,
  children, // optional extra content in the panel, above the Google button
}) {
  return (
    <div className="wsauth">
      <aside className="wsauth__aside">
        <div className="wsauth__asideInner">
          <img className="wsauth__logo wsauth__logo--lg" src={ariseLogo} alt="ARISE by Ccentrik" />
          <div className="wsauth__pitch">
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="wsauth__journey">
            {journey.map((step) => (
              <div className="wsauth__step" key={step.label}>
                <span className="wsauth__stepIcon"><Icon name={step.icon} size={19} /></span>
                <span className="wsauth__stepLabel">{step.label}</span>
              </div>
            ))}
          </div>
          {tags && <p className="wsauth__tags">{tags}</p>}
        </div>
      </aside>

      <main className="wsauth__main">
        <div className="wsauth__panel">
          <img className="wsauth__logo wsauth__logo--sm" src={ariseLogo} alt="ARISE" />
          <h2>{panelTitle}</h2>
          <p className="wsauth__lede">{panelLede}</p>

          {error && (
            <div className="wsauth__alert" role="alert">
              <Icon name="AlertCircle" size={15} /> {error}
            </div>
          )}
          {notConfigured && (
            <div className="wsauth__alert" role="alert">
              <Icon name="AlertCircle" size={15} /> Backend not configured yet — see .env.example.
            </div>
          )}

          {children}
          {children && <div className="wsauth__or"><span>or</span></div>}

          <button type="button" className="wsauth__google" onClick={onGoogleClick} disabled={!configured || signing || authLoading}>
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.15-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
              <path fill="#FBBC05" d="M5.85 14.1a6.6 6.6 0 0 1 0-4.22V7.04H2.18a11 11 0 0 0 0 9.9l3.67-2.84Z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.04l3.67 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
            </svg>
            {signing ? 'Signing in…' : 'Continue with Google'}
          </button>

          <p className="wsauth__foot">{footer}</p>
          {crossLink}
        </div>
      </main>
    </div>
  );
}
