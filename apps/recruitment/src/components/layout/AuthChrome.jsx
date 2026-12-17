import { Link, NavLink } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import logo from '../../assets/arise-logo.png';
import '../../styles/welcome.css';

/* Wraps a login screen (AuthHeroLayout) in the same nav/footer chrome as
   WelcomePage, so the sign-in screens read as part of the same site rather
   than a standalone embed. No login/sign-up CTA in the nav here — unlike
   WelcomePage, we're already on a login page. "About Us" points at
   WelcomePage's #why-us section the same way WelcomePage's own link does
   (see its comment — there's no dedicated About route). */
export default function AuthChrome({ children }) {
  return (
    <div className="ws-chrome">
      <header className="lp-nav">
        <div className="lp-nav__inner">
          <Link to="/" className="lp-nav__brand">
            <img src={logo} alt="ARISE" />
          </Link>

          <nav className="lp-nav__links">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : undefined)}>
              <Icon name="Home" size={14} /> Home
            </NavLink>
            <Link to="/candidate/jobs"><Icon name="Briefcase" size={14} /> Jobs</Link>
            <Link to="/#why-us"><Icon name="Info" size={14} /> About Us</Link>
          </nav>

          <div className="lp-nav__right">
            <button type="button" className="lp-lang">
              <Icon name="Globe" size={14} /> EN <Icon name="ChevronDown" size={12} />
            </button>
          </div>
        </div>
      </header>

      {children}

      <footer className="lp-footer">
        <span>© {new Date().getFullYear()} ARISE by Ccentrik. All rights reserved.</span>
        <span>
          <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link>
        </span>
        <span className="lp-footer__brand">People · Process · Progress</span>
      </footer>
    </div>
  );
}
