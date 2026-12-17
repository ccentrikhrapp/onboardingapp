import { Link, NavLink } from 'react-router-dom';
import Icon from '../components/common/Icon.jsx';
import logo from '../assets/arise-logo.png';
import '../styles/welcome.css';

const FEATURES = [
  { icon: 'Target', tone: 'blue', title: 'Attract Top Talent', desc: 'Reach the right candidates faster.' },
  { icon: 'Zap', tone: 'green', title: 'Streamline Hiring', desc: 'Simplify and automate recruitment.' },
  { icon: 'Users', tone: 'violet', title: 'Collaborate Better', desc: 'Keep your hiring team in sync.' },
  { icon: 'TrendingUp', tone: 'amber', title: 'Build Stronger Teams', desc: 'Hire, onboard, and grow with ease.' },
];

// Placeholder figures matching the reference design — swap for real numbers
// before this ships; nothing here reads from actual system data.
const STATS = [
  { icon: 'UsersRound', value: '5,000+', label: 'Active Candidates' },
  { icon: 'Briefcase', value: '300+', label: 'Open Positions' },
  { icon: 'Building2', value: '50+', label: 'Hiring Teams' },
  { icon: 'TrendingUp', value: '95%', label: 'Faster Hiring' },
];

// The hero visual: no stock/generated photo asset exists in this project,
// so rather than approximate one with a crude illustration, this is an
// honestly-abstract "hiring pipeline" dashboard card — a live-looking
// snapshot of candidates moving through each stage, which also happens to
// be a familiar, credible pattern for a recruitment product's own landing
// page (compare e.g. Linear/Notion's dashboard-preview heroes).
const PIPELINE = [
  { icon: 'FileText', label: 'Apply', count: 120 },
  { icon: 'Search', label: 'Review', count: 76 },
  { icon: 'MessagesSquare', label: 'Interview', count: 34 },
  { icon: 'BadgeCheck', label: 'Select', count: 18 },
  { icon: 'UserRoundCheck', label: 'Employed', count: 12 },
];
const CHART_BARS = [46, 68, 52, 84, 64];

/* The shared front door for this app. Nav carries both destinations
   directly (Candidate Login / TA Login) instead of one generic CTA, so a
   returning user of either kind can skip the hero entirely. "About Us" has
   no dedicated route, so it scrolls to the Why Choose Us section instead of
   linking to a page that doesn't exist. */
export default function WelcomePage() {
  return (
    <div className="lp">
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
            <Link to="/candidate/login" className="lp-nav__cta lp-nav__cta--ghost">
              <Icon name="CircleUserRound" size={16} /> Candidate Login
            </Link>
            <Link to="/ta/login" className="lp-nav__cta">
              <Icon name="Briefcase" size={16} /> TA Login
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero__text">
            <p className="lp-badge"><Icon name="Sparkles" size={13} /> AI-Powered Recruitment Platform</p>
            <h1 className="lp-hero__title">
              From Application<br />to <span>Employee.</span>
            </h1>
            <p className="lp-hero__sub">
              A unified hiring platform to attract, evaluate, select, and hire the right talent — faster.
            </p>
            <div className="lp-hero__actions">
              <Link to="/candidate/jobs" className="lp-hero__cta lp-hero__cta--primary">
                Explore Jobs <Icon name="ArrowRight" size={15} />
              </Link>
              <Link to="/candidate/login" className="lp-hero__cta lp-hero__cta--ghost">
                Candidate Portal
              </Link>
            </div>
          </div>

          <div className="lp-hero__visual" aria-hidden="true">
            <span className="lp-blob lp-blob--1" />
            <span className="lp-blob lp-blob--2" />

            <div className="lp-panel">
              <div className="lp-panel__head">
                <span className="lp-panel__dot" />
                <span>Hiring Pipeline</span>
                <span className="lp-panel__badge">+128 hired</span>
              </div>
              <div className="lp-funnel">
                {PIPELINE.map((s, i) => (
                  <div className="lp-funnel__step" key={s.label}>
                    <span className="lp-funnel__icon"><Icon name={s.icon} size={15} /></span>
                    <b>{s.count}</b>
                    <p>{s.label}</p>
                    {i < PIPELINE.length - 1 && <span className="lp-funnel__arrow"><Icon name="ChevronRight" size={12} /></span>}
                  </div>
                ))}
              </div>
              <div className="lp-panel__bars">
                {CHART_BARS.map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}
              </div>
              <p className="lp-panel__caption">Applications trending up this quarter</p>
            </div>

            <div className="lp-float">
              <span className="lp-float__check"><Icon name="Check" size={12} /></span>
              <div>
                <b>Application submitted</b>
                <span>Senior Frontend Engineer</span>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-features" id="why-us">
          <div className="lp-features__grid">
            {FEATURES.map((f) => (
              <div className="lp-feature" key={f.title}>
                <span className={`lp-feature__icon lp-feature__icon--${f.tone}`}><Icon name={f.icon} size={18} /></span>
                <b>{f.title}</b>
                <p>{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-stats-wrap">
          <div className="lp-stats">
            {STATS.map((s) => (
              <div className="lp-stat" key={s.label}>
                <span className="lp-stat__icon"><Icon name={s.icon} size={18} /></span>
                <div>
                  <b>{s.value}</b>
                  <p>{s.label}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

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
