import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import NotificationBell from './NotificationBell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import logo from '../../assets/arise-logo.png';
import { listVerifications } from '../../api/verification.js';
import { listOnboardingCases } from '../../api/onboarding.js';
import { listOnboardingTasks } from '../../api/onboardingTasks.js';
import { useAuth } from '../../context/AuthContext.jsx';

const ACTIVE_ONBOARDING = new Set(['onboarding_initiated', 'documents_pending', 'documents_submitted', 'verification_in_progress', 'formalities_pending']);

/* Fixed, white sticky top navbar — replaces the left sidebar entirely,
   mirroring apps/recruitment's TATopNav3 (same markup/CSS structure; nav
   items, role-gating and badge counts below are ported as-is from the
   former HRSidebar, not redesigned). */
export default function HRTopNav() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const [counts, setCounts] = useState({ verification: 0, onboarding: 0, requests: 0 });

  const isHrStaff = role === 'admin' || role === 'hr';
  const isSuperAdmin = role === 'admin';

  useEffect(() => {
    if (!isHrStaff) return;
    Promise.all([listVerifications(), listOnboardingCases()])
      .then(([verifications, cases]) => {
        setCounts((c) => ({
          ...c,
          verification: (verifications || []).filter((v) => ['pending', 'under_review'].includes(v.status)).length,
          onboarding: (cases || []).filter((c2) => ACTIVE_ONBOARDING.has(c2.status)).length,
        }));
      })
      .catch(() => {});
  }, [isHrStaff]);

  // A Super Admin's own in-app signal that an organisational account
  // request is waiting on them (see former HRSidebar for the full note on
  // why this doesn't depend on email delivery).
  useEffect(() => {
    if (!isSuperAdmin) return;
    listOnboardingTasks()
      .then((tasks) => setCounts((c) => ({ ...c, requests: (tasks || []).filter((t) => t.key === 'email_setup' && t.status === 'in_progress').length })))
      .catch(() => {});
  }, [isSuperAdmin]);

  const nav = isHrStaff ? [
    { to: '/hr', label: 'Dashboard', end: true },
    { to: '/hr/verification', label: 'Verification queue', count: counts.verification },
    { to: '/hr/candidates', label: 'Candidates', count: counts.onboarding },
    { to: '/hr/employees', label: 'Employees' },
    { to: '/hr/activity', label: 'Activity', count: isSuperAdmin ? counts.requests : 0 },
    ...(isSuperAdmin ? [{ to: '/hr/team', label: 'Teams' }] : []),
    { to: '/hr/settings', label: 'Settings' },
  ] : [
    { to: '/hr/tasks', label: 'My onboarding tasks', end: true },
    { to: '/hr/profile', label: 'Profile' },
  ];

  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const inputRef = useRef(null);

  const openSearch = () => {
    setSearchOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const submit = (e) => {
    e.preventDefault();
    if (q.trim()) {
      navigate(`/hr/candidates?q=${encodeURIComponent(q.trim())}`);
      setSearchOpen(false);
      setQ('');
    }
  };

  return (
    <header className="hr-topnav3">
      <img className="hr-topnav3__logo" src={logo} alt="ARISE" />

      {!searchOpen && (
        <nav className="hr-topnav3__pills">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `hr-topnav3__pill${isActive ? ' active' : ''}`}>
              {item.label}
              {!!item.count && <span className="hr-topnav3__pill-count">{item.count}</span>}
            </NavLink>
          ))}
        </nav>
      )}

      {searchOpen && (
        <form className="hr-topnav3__searchbar" onSubmit={submit}>
          <Icon name="Search" size={16} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search candidates, employees…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onBlur={() => !q && setSearchOpen(false)}
            onKeyDown={(e) => e.key === 'Escape' && setSearchOpen(false)}
          />
        </form>
      )}

      <div className="hr-topnav3__tools">
        {!searchOpen && isHrStaff && (
          <button type="button" className="hr-topnav3__iconbtn" onClick={openSearch} aria-label="Search">
            <Icon name="Search" size={16} />
          </button>
        )}
        <a className="hr-topnav3__iconbtn" href="mailto:support@ccentrik.app" title="Need help? Visit our Help Center" aria-label="Help">
          <Icon name="LifeBuoy" size={16} />
        </a>
        <NotificationBell />
        <ProfileMenu links={[{ label: 'Profile & settings', icon: 'Settings', to: '/hr/settings' }]} />
      </div>
    </header>
  );
}
