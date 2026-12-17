import { useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import NotificationBell from './NotificationBell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import logo from '../../assets/arise-logo.png';
import { useAuth } from '../../context/AuthContext.jsx';

/* Fixed, white sticky top navbar — replaces the left sidebar entirely,
   mirroring apps/recruitment's TATopNav3 (same markup/CSS structure). Nav
   items are plain labels with no badge counts, matching TA's live
   TATopNav3 exactly — per-module counts, if ever needed, belong inside
   the relevant module's own page, not the global nav. */
export default function HRTopNav() {
  const navigate = useNavigate();
  const { role } = useAuth();

  const isHrStaff = role === 'admin' || role === 'hr';
  const isSuperAdmin = role === 'admin';

  const nav = isHrStaff ? [
    { to: '/hr', label: 'Dashboard', end: true },
    { to: '/hr/verification', label: 'Pre-Offer Candidates' },
    { to: '/hr/candidates', label: 'Onboarding' },
    { to: '/hr/employees', label: 'Employees' },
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
