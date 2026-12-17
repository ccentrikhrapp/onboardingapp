import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import Icon from '../components/common/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLE_META } from '../constants/roles.js';
import { useGoogleSignIn } from '../components/auth/useGoogleSignIn.js';
import { emailError } from '../utils/validation.js';
import { isAuthReturn, hasStoredSession, returnErrorMessage, cleanAuthUrl, SIGN_IN_FAILED, NOT_AUTHORIZED } from '../utils/authFlow.js';
import { setTaRememberMe } from '../lib/supabase.js';
import ariseLogo from '../assets/arise-logo.png';
import '../styles/recruiter-auth.css';

function homeForRole(role) {
  return ROLE_META[role]?.home || '/candidate';
}

const JOURNEY = [
  { label: 'Apply', icon: 'FileText' },
  { label: 'Review', icon: 'Search' },
  { label: 'Interview', icon: 'Video' },
  { label: 'Select', icon: 'UserCheck' },
  { label: 'Employee', icon: 'CircleUserRound' },
];

/* Talent Acquisition's own sign-in — a distinct page from the candidate one
   (route, copy, layout). Its own layout/styles live entirely in
   recruiter-auth.css (.rsx*), separate from the candidate/public site's
   .wsauth/.lp-nav, so redesigning this page cannot affect those. Recruiters
   get a password form too (for accounts an admin has provisioned), on top
   of Google — candidates only ever use Google. */
export default function TALoginPage() {
  const { configured, session, role, loading: authLoading, signInWithPassword, requestPasswordReset, signOut } = useAuth();
  const { error: googleError, signing, trigger } = useGoogleSignIn('/ta/login');

  const [email, setEmail] = useState(() => { try { return new URLSearchParams(window.location.search).get('email') || ''; } catch { return ''; } });
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  // Default stays true so this matches existing behaviour (always
  // persisted) unless someone actively unchecks it — see lib/supabase.js's
  // taAwareStorage for what this actually controls (localStorage vs.
  // sessionStorage for the session itself, not just a UI preference).
  const [rememberMe, setRememberMe] = useState(true);
  const [formError, setFormError] = useState(() => {
    // Set by AuthContext when a disabled account was just signed out.
    try {
      const n = sessionStorage.getItem('ccx_auth_notice');
      if (n) sessionStorage.removeItem('ccx_auth_notice');
      if (n) return n;
      // Supabase sends the browser back with an error in the URL when the
      // database refuses to create the account (e.g. a removed member's
      // address signing in with Google) — shown in plain language.
      return returnErrorMessage();
    } catch { return ''; }
  });
  const [formInfo, setFormInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Already signed in — send them straight to their own portal instead of
  // trapping them on a dead-end "wrong account type" screen (see the
  // matching fix in LoginPage.jsx — same bug, same reason: a stray link can
  // land any already-authenticated role on this staff-only page).
  // A Google account that isn't on the staff list still gets a (candidate)
  // session from Google — it must never look like a successful staff login.
  const notStaff = configured && !authLoading && role === 'candidate';
  // Signed in with Google but no usable profile could be loaded: say so plainly
  // and reset, instead of leaving a silent login form.
  const noProfile = configured && !authLoading && !!session && !session.user?.is_anonymous && !role;
  useEffect(() => {
    if (authLoading) return;
    cleanAuthUrl();
    if (noProfile) {
      setFormError(SIGN_IN_FAILED);
      signOut();
    }
  }, [authLoading, noProfile]); // eslint-disable-line react-hooks/exhaustive-deps

  if (configured && !authLoading && role && !notStaff) {
    return <Navigate to={homeForRole(role)} replace />;
  }
  // Coming back from Google (or restoring a saved session): show one calm
  // "signing you in" screen — never the login form, never the main screen.
  if (configured && authLoading && (isAuthReturn() || hasStoredSession())) {
    return (
      <div className="rsx-loading">
        <div style={{ textAlign: 'center' }}>
          <span className="rsx__spinner" style={{ display: 'inline-block', borderTopColor: '#2563eb', borderColor: 'rgba(37,99,235,0.2)' }} />
          <p style={{ marginTop: 12, fontSize: 13.5, color: '#667085' }}>Signing you in…</p>
        </div>
      </div>
    );
  }

  const forgot = async () => {
    setFormInfo('');
    const trimmed = email.trim();
    const msg = emailError(trimmed, { required: true });
    if (msg) { setFormError('Enter your email above, then choose Forgot password.'); return; }
    setFormError('');
    await requestPasswordReset(trimmed);
    setFormInfo(`If an account exists for ${trimmed}, we've emailed a password reset link.`);
  };

  const submitPassword = async (e) => {
    e.preventDefault();
    if (submitting || !configured) return;
    setFormError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setFormError('Enter your email and password.');
      return;
    }
    const emailMsg = emailError(trimmedEmail, { required: true });
    if (emailMsg) {
      setFormError(emailMsg);
      return;
    }
    setSubmitting(true);
    setTaRememberMe(rememberMe);
    const { error } = await signInWithPassword(trimmedEmail, password);
    if (error) {
      setFormError(
        error.message === 'Invalid login credentials' ? 'Incorrect email or password.'
          : /banned/i.test(error.message) ? 'Your account has been disabled. Please contact your administrator.'
            : SIGN_IN_FAILED,
      );
      setSubmitting(false);
    }
  };

  const errorMessage = googleError || (notStaff ? NOT_AUTHORIZED : formError);

  return (
    <div className="rsx-page">
      <div className="rsx">
        <aside className="rsx__brand">
          <div className="rsx__brandInner">
            <img className="rsx__logo" src={ariseLogo} alt="ARISE by Ccentrik" />
            <h1 className="rsx__headline">From Application to Employee.</h1>
            <p className="rsx__sub">A unified recruitment platform designed to attract, evaluate, select, and onboard the right talent.</p>
            <div className="rsx__journey">
              {JOURNEY.map((step) => (
                <div className="rsx__step" key={step.label}>
                  <span className="rsx__stepIcon"><Icon name={step.icon} size={19} /></span>
                  <span className="rsx__stepLabel">{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <main className="rsx__formside">
          <div className="rsx__formwrap">
            <h2 className="rsx__title">Recruiter sign-in</h2>
            <p className="rsx__lede">Sign in with your ARISE credentials or Google account.</p>

            {notStaff && (
              <button type="button" className="rsx__forgot" style={{ display: 'block', marginBottom: 16 }} onClick={() => signOut()}>
                Use a different account
              </button>
            )}
            {formInfo && (
              <div className="rsx__alert rsx__alert--ok" role="status">
                <Icon name="Check" size={15} /> {formInfo}
              </div>
            )}
            {errorMessage && (
              <div className="rsx__alert" role="alert">
                <Icon name="AlertCircle" size={15} /> {errorMessage}
              </div>
            )}
            {!configured && (
              <div className="rsx__alert" role="alert">
                <Icon name="AlertCircle" size={15} /> Sign-in is temporarily unavailable. Please try again shortly.
              </div>
            )}

            <form onSubmit={submitPassword} noValidate>
              <label className="rsx__field">
                <span className="rsx__label">Email Address</span>
                <input
                  type="email" className="rsx__input" autoComplete="username" placeholder="name@ccentrik.com"
                  value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email Address"
                />
              </label>
              <label className="rsx__field">
                <span className="rsx__label">Password</span>
                <span className="rsx__inputBox">
                  <input
                    type={showPw ? 'text' : 'password'} className="rsx__input" autoComplete="current-password"
                    placeholder="Enter your password" value={password}
                    onChange={(e) => setPassword(e.target.value)} aria-label="Password"
                  />
                  <button type="button" className="rsx__eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                    <Icon name={showPw ? 'EyeOff' : 'Eye'} size={16} />
                  </button>
                </span>
              </label>
              <div className="rsx__row">
                <label className="rsx__remember">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                  Remember me
                </label>
                <button type="button" className="rsx__forgot" onClick={forgot}>Forgot password?</button>
              </div>
              <button type="submit" className="rsx__submit" disabled={!configured || submitting}>
                {submitting ? <><span className="rsx__spinner" /> Signing in…</> : <>Sign in <Icon name="ArrowRight" size={16} /></>}
              </button>
            </form>

            <div className="rsx__or"><span>or</span></div>

            <button
              type="button" className="rsx__google"
              onClick={() => { setTaRememberMe(rememberMe); trigger(); }}
              disabled={!configured || signing || authLoading}
            >
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.15-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
                <path fill="#FBBC05" d="M5.85 14.1a6.6 6.6 0 0 1 0-4.22V7.04H2.18a11 11 0 0 0 0 9.9l3.67-2.84Z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.04l3.67 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
              </svg>
              {signing ? 'Signing in…' : 'Continue with Google'}
            </button>

            <p className="rsx__foot">For internal use by the ARISE Talent Acquisition team.</p>
          </div>
        </main>
      </div>

      <footer className="rsx-footer">
        <span className="rsx-footer__left">© {new Date().getFullYear()} ARISE by Ccentrik. All rights reserved.</span>
        <span className="rsx-footer__tag">People · Process · Progress</span>
        <span className="rsx-footer__right">
          <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link>
        </span>
      </footer>
    </div>
  );
}
