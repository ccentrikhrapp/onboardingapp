import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { SITE_URL } from '../../lib/supabase.js';
import { callFn } from '../../api/client.js';

const DISMISS_KEY = 'ccx_gconnect_dismissed';
// These two accounts are password-only (see AuthContext) — the normal
// Connect Google button below is a Supabase Auth sign-in, which isn't safe
// to run against them, so their "needs Meet" case uses the standalone
// Calendar-only flow (oauth-google-authorize/callback, see
// GoogleWorkspaceCard.jsx) instead. Their "needs email" case never applies —
// Email Settings (App Password) already covers that for them — so this
// banner only ever offers the Meet prompt for this group.
const PASSWORD_ONLY_EMAILS = ['sarthak.tyagi@ccentrik.com', 'sachin.chaudhary@ccentrik.com'];

/* Staff sign in with basic Google identity only. Sending email and creating
   Meet links needs extra Google permissions, asked for once, on purpose, here.
   `needCalendar` is true where interviews are scheduled (Talent Acquisition). */
export default function ConnectGoogleBanner({ needCalendar = false, settingsPath = '/' }) {
  const { connectGoogle, profile } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState(null); // null = unknown yet
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });

  const refresh = useCallback(() => {
    callFn('google-connection', { body: {} }).then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    refresh();
    const onConnected = () => setTimeout(refresh, 800);
    window.addEventListener('ccx-google-connected', onConnected);
    return () => window.removeEventListener('ccx-google-connected', onConnected);
  }, [refresh]);

  // Email: the person's own App Password (Settings -> Email, like the CRM), or a connected
  // Google account, or a server-side company mailbox. Google is otherwise needed only for
  // Meet links (Talent Acquisition), which is a calendar permission.
  const passwordOnly = profile?.email && PASSWORD_ONLY_EMAILS.includes(profile.email.toLowerCase());
  const emailOk = status && (status.mailSaved || status.connected || status.mailConfigured);
  // Password-only accounts set email up via App Password, never via this
  // banner's "Connect Google" path (status.connected can't reflect a
  // sign-in-based grant they never made) — so needsEmail never applies here.
  const needsEmail = status && !emailOk && !passwordOnly;
  const needsMeet = status && emailOk && needCalendar && !status.calendar;
  if (!status || dismissed || (!needsEmail && !needsMeet)) return null;

  const connect = async () => {
    setBusy(true);
    setProblem('');
    if (passwordOnly) {
      try {
        const { url } = await callFn('oauth-google-authorize', { body: {} });
        window.location.href = url;
      } catch {
        setProblem("We couldn't open Google. Please try again.");
        setBusy(false);
      }
      return;
    }
    const { error } = await connectGoogle(`${SITE_URL}${window.location.pathname}`);
    if (error) {
      setProblem("We couldn't open Google. Please try again.");
      setBusy(false);
    }
  };
  const dismiss = () => {
    setDismissed(true);
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
  };

  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 20px', background: '#eef4ff', borderBottom: '1px solid #cfe0ff', color: '#1e3a8a', fontSize: 13 }}>
      <span style={{ flex: '1 1 320px' }}>
        {needsEmail
          ? <><strong>Set up your email</strong> so interview invitations, offers and other emails are sent from your own address. Add your Gmail App Password once in Settings.</>
          : <><strong>Connect your Google account</strong> so interview Meet links are created on your own calendar. You approve it once.</>}
        {problem && <span style={{ color: '#b91c1c' }}> {problem}</span>}
      </span>
      {needsEmail ? (
        <button type="button" onClick={() => navigate(settingsPath)} style={{ padding: '7px 14px', borderRadius: 8, border: 0, background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Open Settings</button>
      ) : (
        <button type="button" onClick={connect} disabled={busy} style={{ padding: '7px 14px', borderRadius: 8, border: 0, background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
          {busy ? 'Opening Google…' : 'Connect Google'}
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Dismiss" style={{ background: 'none', border: 0, color: '#1e3a8a', cursor: 'pointer', fontSize: 13 }}>Later</button>
    </div>
  );
}
