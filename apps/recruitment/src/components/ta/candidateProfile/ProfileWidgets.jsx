import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../common/Icon.jsx';
import Card from '../Card.jsx';
import Tag from '../Tag.jsx';
import Button from '../Button.jsx';
import { formatDate, initialsOf, avatarToneOf } from '../../../utils/format.js';
import { PIPELINE_STAGES, stageIndexForStatus, stageBadgeForStatus, APP_STATUS } from '../../../constants/statuses.js';
import { resumeUrl } from '../../../api/resumes.js';

const ATS_RECOMMENDATION_TONE = { 'Strong Match': 'green', 'Good Match': 'blue', 'Partial Match': 'amber', 'Low Match': 'red' };
const ATS_RECOMMENDATION_COLOR = { 'Strong Match': 'var(--ta-green, #159D75)', 'Good Match': 'var(--ta-blue)', 'Partial Match': '#E4A33B', 'Low Match': 'var(--tag-red-fg)' };

/* A ring gauge drawn with two stacked SVG circles — shared by the compact
   header widget and the full ATS Analysis page, so both read the exact same
   stored applications.ats_score, never two different renderings of it. */
export function ScoreRing({ value = 0, size = 128, stroke = 12, color = 'var(--ta-coral)' }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ta-line-soft)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} strokeLinecap="round"
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(size * 0.23), fontWeight: 800, color: 'var(--ta-ink)',
      }}>
        {Math.round(pct)}
      </div>
    </div>
  );
}

/* Identity header: name, status, candidate/application codes, job title,
   contact line, plus a compact ATS widget (click -> the full ATS Analysis
   page) replacing the old full-width AtsCard that used to sit inline. */
export function ProfileHeader({ candidateId, app, isAdminTier, tas, assignTo, setAssignTo, assigning, onAssign }) {
  const navigate = useNavigate();
  const p = app.personal;
  const pr = app.professional;
  const badge = stageBadgeForStatus(app.status);
  const rejected = app.status === APP_STATUS.REJECTED;

  const name = `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Candidate';
  const tone = avatarToneOf(name);

  return (
    <Card bodyStyle={{ padding: '16px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18, flexWrap: 'wrap' }}>
        <span className={`ta-avatar ta-avatar--${tone}`} style={{ width: 46, height: 46, fontSize: 16, flexShrink: 0 }}>{initialsOf(name)}</span>

        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong className="ta-profile-name" style={{ fontSize: 20 }}>{name}</strong>
            <span className={`ta-statuspill ta-statuspill--${badge.tone}`}>{badge.label}</span>
          </div>
          <div className="ta-cell-sub" style={{ marginTop: 2 }}>
            {app.candidateId}{app.candidateCode ? ` · ${app.candidateCode}` : ''} · <span className="ta-candnav__jobtitle">{app.jobTitle}</span>
          </div>
          <div className="ta-profile-meta" style={{ marginTop: 4 }}>
            {p.email && <span><Icon name="Mail" size={12} /> {p.email}</span>}
            {p.mobile && <span><Icon name="Phone" size={12} /> {p.mobile}</span>}
            {p.currentLocation && <span><Icon name="MapPin" size={12} /> {p.currentLocation}</span>}
          </div>

          {/* Fills the row's full width instead of leaving it blank when
              there's no ATS widget to its right — same facts either way. */}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--ta-line-soft)' }}>
            <SummaryCards app={app} />
          </div>
        </div>

        {/* Right rail: always does something with this column — actions on
            top, then either the real ATS widget or (so the column is never
            dead space for a candidate with no score yet) a plain note. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'stretch', minWidth: 200 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {isAdminTier && (
              <>
                <select className="ta-select ta-select--pill" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign to">
                  <option value="">{app.assignedTaId ? `Reassign (now: ${app.assignedTo || 'Unassigned'})` : 'Assign to…'}</option>
                  {tas.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
                </select>
                {assignTo && <Button variant="ghost" onClick={onAssign} disabled={assigning}>{assigning ? 'Assigning…' : 'Assign'}</Button>}
              </>
            )}
            {p.email && (
              <a className="ta-btn ta-btn--gradient" href={`mailto:${p.email}`}><Icon name="Mail" size={14} /> Send Email</a>
            )}
          </div>

          {app.atsScore && (
            <button
              type="button"
              className="ta-profile-ats"
              style={{ borderColor: ATS_RECOMMENDATION_COLOR[app.atsScore.recommendation] || 'var(--ta-line)' }}
              onClick={() => navigate(`/ta/candidates/${candidateId}/ats`)}
              title="View full ATS analysis"
            >
              <ScoreRing value={app.atsScore.overall} size={92} stroke={9} color={ATS_RECOMMENDATION_COLOR[app.atsScore.recommendation] || 'var(--ta-coral)'} />
              <div className="ta-profile-ats__body">
                <span className="ta-profile-ats__label">ATS Match Score</span>
                <Tag tone={ATS_RECOMMENDATION_TONE[app.atsScore.recommendation] || 'grey'}>{app.atsScore.recommendation}</Tag>
                <span className="ta-profile-ats__cta">View full analysis <Icon name="ChevronRight" size={13} /></span>
              </div>
            </button>
          )}
        </div>
      </div>

      {app.status === APP_STATUS.RETURNED && (
        <div className="ta-note ta-note--warn" style={{ marginTop: 12 }}><Icon name="RotateCcw" size={15} /> Returned to candidate: {app.returnReason}</div>
      )}
      {rejected && (
        <div className="ta-note ta-note--err" style={{ marginTop: 12 }}><Icon name="XCircle" size={15} /> Application closed{app.rejectReason ? `: ${app.rejectReason}` : ''}</div>
      )}
      {app.cooldownUntil && new Date(app.cooldownUntil) > new Date() && (
        <div className="ta-note ta-note--info" style={{ marginTop: 12, flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div><Icon name="Snowflake" size={15} /> <strong>Candidate frozen</strong> until {new Date(app.cooldownUntil).toLocaleDateString('en-IN', { dateStyle: 'medium' })}.</div>
          {app.cooldownReason && <div className="ta-cell-sub">Reason: {app.cooldownReason}</div>}
        </div>
      )}
    </Card>
  );
}

/* The 5 summary cards (Experience, Notice Period, Source, Submitted On,
   Assigned To) — the same real fields the old info-strip showed, as cards
   instead of a strip. Application Type is intentionally not shown here. */
export function SummaryCards({ app }) {
  const pr = app.professional;
  const items = [
    ['GraduationCap', 'Experience', pr.totalExperience ? `${pr.totalExperience} yrs` : '—', 'blue'],
    ['Clock3', 'Notice Period', pr.noticePeriod || '—', 'amber'],
    ['Globe', 'Source', app.source || '—', 'lavender'],
    ['CalendarDays', 'Submitted On', formatDate(app.submittedAt), 'green'],
    ['UserRoundCheck', 'Assigned To', app.assignedTo || 'Unassigned', 'pink'],
  ];
  return (
    <div className="ta-summaryline">
      {items.map(([icon, label, value, tone]) => (
        <span key={label} className="ta-summaryline__item">
          <span className={`ta-summaryline__icon ta-summaryline__icon--${tone}`}><Icon name={icon} size={13} /></span>
          <span className="ta-summaryline__label">{label}:</span>
          <span className="ta-summaryline__value">{value}</span>
        </span>
      ))}
    </div>
  );
}

function formatBytes(n) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/* Full Resume, on the overview page itself — just the two things asked for:
   Download (forces a save-to-disk via Content-Disposition) and View in Tab
   (opens the same file in a new browser tab, letting the browser's own
   viewer/handler take it from there). No inline iframe/embed here — that's
   a separate, heavier preview this section deliberately doesn't attempt. */
export function FullResumeCard({ app }) {
  const [state, setState] = useState({ status: 'loading', url: null, downloadUrl: null });
  const resumePath = app.resumePath;
  const fileName = app.resumeMeta?.name || (resumePath ? resumePath.split('/').pop() : 'Resume');

  useEffect(() => {
    let cancelled = false;
    if (!resumePath) { setState({ status: 'missing', url: null, downloadUrl: null }); return undefined; }
    setState({ status: 'loading', url: null, downloadUrl: null });
    Promise.all([resumeUrl(resumePath, false), resumeUrl(resumePath, true)])
      .then(([url, downloadUrl]) => { if (!cancelled) setState({ status: 'ready', url, downloadUrl }); })
      .catch(() => { if (!cancelled) setState({ status: 'error', url: null, downloadUrl: null }); });
    return () => { cancelled = true; };
  }, [resumePath]);

  return (
    <Card title="Full Resume">
      {state.status === 'missing' && <p className="ta-cell-mute">No resume was uploaded for this candidate.</p>}
      {state.status === 'loading' && <p className="ta-cell-sub">Loading resume…</p>}
      {state.status === 'error' && <p className="ta-cell-sub" style={{ color: 'var(--tag-red-fg)' }}>Could not access this resume.</p>}
      {state.status === 'ready' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span className="ta-cell-strong" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Icon name="FileText" size={16} /> {fileName}
            {app.resumeMeta?.size ? <span className="ta-cell-sub"> · {formatBytes(app.resumeMeta.size)}</span> : null}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <a className="ta-btn ta-btn--ghost" href={state.downloadUrl} download={fileName}>
              <Icon name="Download" size={14} /> Download
            </a>
            <Button icon="ArrowUpRight" onClick={() => window.open(state.url, '_blank', 'noopener')}>View in Tab</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/* Just the stage this candidate is actually in right now — not the whole
   pipeline at once. */
export function CurrentStageCard({ candidateId, app }) {
  const navigate = useNavigate();
  const rejected = app.status === APP_STATUS.REJECTED;
  // stageIndexForStatus returns -1 for REJECTED — it's a terminal status
  // orthogonal to the pipeline index, not "stage 0". Showing "Step 1" for a
  // candidate actually rejected much later (e.g. after interviews) would be
  // actively wrong, so a rejected application gets its own closed state
  // instead of a guessed stage number.
  const idx = stageIndexForStatus(app.status);
  const stage = idx >= 0 ? PIPELINE_STAGES[idx] : null;
  const enteredAt = app.events?.length ? app.events[app.events.length - 1].at : app.submittedAt;
  const daysInStage = enteredAt ? Math.max(0, Math.floor((Date.now() - new Date(enteredAt).getTime()) / 86400000)) : null;

  if (rejected || !stage) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="ta-stage-dot is-rejected"><Icon name="X" size={13} /></span>
          <div>
            <span className="ta-info__label">Current Stage</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <strong className="ta-cell-strong" style={{ fontSize: 15 }}>Application Closed</strong>
              <Tag tone="red">Rejected</Tag>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="ta-info__label">Current Stage</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <span className="ta-stage-dot is-current">{idx + 1}</span>
            <strong className="ta-cell-strong" style={{ fontSize: 15 }}>Step {idx + 1} · {stage.label}</strong>
          </div>
          {enteredAt && <div className="ta-cell-sub" style={{ marginTop: 6 }}>Entered {formatDate(enteredAt)}{daysInStage != null ? ` · ${daysInStage} day${daysInStage === 1 ? '' : 's'} in this stage` : ''}</div>}
        </div>
        <Button variant="ghost" icon="ChevronRight" onClick={() => navigate(`/ta/candidates/${candidateId}/stage/${stage.key}`)}>
          View Stage Details
        </Button>
      </div>
    </Card>
  );
}

/* Every stage reached so far (Completed or In Progress), each its own
   clickable row -> its own page. Stages the candidate hasn't gotten to yet
   aren't shown at all — there's nothing to look at there yet. */
export function RecruitmentStageList({ candidateId, app }) {
  const navigate = useNavigate();
  // -1 for REJECTED (see CurrentStageCard) — no stage renders as current or
  // done in that case, same as the rest of this redesign's handling of a
  // closed application: it's a terminal state, not "stuck at stage 0".
  const currentIdx = stageIndexForStatus(app.status);
  const reached = currentIdx >= 0 ? PIPELINE_STAGES.slice(0, currentIdx + 1) : [];
  return (
    <Card
      title="Recruitment Stages"
      action={(
        <button type="button" className="ta-link" onClick={() => navigate(`/ta/candidates/${candidateId}/activity`)}>
          View Full Activity Timeline <Icon name="ChevronRight" size={13} />
        </button>
      )}
    >
      {reached.length === 0 ? (
        <p className="ta-cell-mute">No stage history for a closed application.</p>
      ) : (
      <div className="ta-stagelist">
        {reached.map((s, i) => {
          const isCurrent = i === currentIdx;
          const isDone = i < currentIdx;
          const status = isCurrent ? 'In Progress' : 'Completed';
          const tone = isCurrent ? 'blue' : 'green';
          return (
            <button key={s.key} type="button" className="ta-stagelist__row" onClick={() => navigate(`/ta/candidates/${candidateId}/stage/${s.key}`)}>
              <span className="ta-stagelist__num">{isDone ? <Icon name="Check" size={13} /> : i + 1}</span>
              <span className="ta-stagelist__label">{s.label}</span>
              <Tag tone={tone}>{status}</Tag>
              {i === 0 && app.submittedAt && <span className="ta-cell-sub">{formatDate(app.submittedAt)}</span>}
              <Icon name="ChevronRight" size={15} />
            </button>
          );
        })}
      </div>
      )}
    </Card>
  );
}

/* Last few events on the main profile, with a link to the full page. The
   list here is whatever RLS already returned (see application_events_select)
   — no client-side role filtering needed or wanted. */
export function ActivityPreview({ candidateId, app }) {
  const navigate = useNavigate();
  const events = app.events || [];
  const recent = events.slice(-5).reverse();
  return (
    <Card
      title="Activity"
      action={events.length > 0 && (
        <button type="button" className="ta-link" onClick={() => navigate(`/ta/candidates/${candidateId}/activity`)}>
          View All <Icon name="ChevronRight" size={13} />
        </button>
      )}
    >
      {events.length === 0 ? (
        <p className="ta-cell-mute">No activity yet.</p>
      ) : (
        <ol className="ta-timeline">
          {recent.map((a) => (
            <li key={a.id}>
              <span className="ta-timeline__dot"><Icon name="Check" size={9} /></span>
              <div>
                <div className="ta-cell-strong">{a.title}</div>
                <div className="ta-cell-sub">{formatDate(a.at)} · {a.actor}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

// advance/further_review/not_progressing -> 100/50/0, averaged across every
// round that actually has feedback yet. null (never 0) when no round has
// been scored, so the tile can hide instead of showing a misleading 0%.
function avgInterviewScore(rounds) {
  const scores = (rounds || [])
    .map((r) => r.interview_feedback?.[0]?.decision)
    .filter(Boolean)
    .map((d) => ({ advance: 100, further_review: 50, not_progressing: 0 }[d]));
  if (!scores.length) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

/* The full ATS breakdown — same computed fields the compact header widget
   summarizes, here in full (every ring + the matched/missing skill
   checklist). Reads applications.ats_score as stored; never recomputed
   client-side. */
export function AtsAnalysisCard({ ats, rounds }) {
  if (!ats) return <p className="ta-cell-mute">No ATS score available for this application.</p>;
  const metrics = [
    ['Skills match', ats.skillsMatch],
    ['Experience match', ats.experienceMatch],
    ['JD Keywords match', ats.jdKeywordMatch],
    ['Education match', ats.educationMatch],
  ];
  const interviewScore = avgInterviewScore(rounds);
  if (interviewScore != null) metrics.push(['Avg Interview Score', interviewScore]);
  const totalReq = (ats.matchedSkills?.length || 0) + (ats.missingSkills?.length || 0);
  return (
    <div className="ta-ats">
      <div className="ta-ats__row">
        {metrics.map(([label, value]) => (
          <div key={label} className="ta-ats__tile">
            <ScoreRing value={value} size={56} stroke={6} color="var(--ta-blue)" />
            <div className="ta-ats__label">{label}</div>
          </div>
        ))}
        <div className="ta-ats__score">
          <div className="ta-ats__score-head">
            <span>ATS Match Score</span>
            <Tag tone={ATS_RECOMMENDATION_TONE[ats.recommendation] || 'grey'}>{ats.recommendation}</Tag>
          </div>
          <ScoreRing value={ats.overall} size={86} stroke={9} />
          {totalReq > 0 && <span className="ta-cell-sub">{ats.matchedSkills.length} of {totalReq} requirements matched</span>}
        </div>
      </div>
      {totalReq > 0 && (
        <div className="ta-ats__skills">
          <span className="ta-info__label">Skill & experience requirements</span>
          <div className="ta-ats__checklist">
            {ats.matchedSkills.map((s) => (
              <span key={s} className="ta-ats__check is-met"><Icon name="Check" size={13} /> {s}</span>
            ))}
            {ats.missingSkills.map((s) => (
              <span key={s} className="ta-ats__check"><Icon name="X" size={13} /> {s}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* Links to the sub-pages that used to be in-place tabs. */
export function QuickLinks({ candidateId }) {
  const navigate = useNavigate();
  const links = [
    ['User', 'Contact & Profile', 'contact'],
    ['GraduationCap', 'Experience & Education', 'experience'],
    ['FileText', 'Resume & Documents', 'resume'],
    ['MessageSquare', 'Remarks & Notes', 'notes'],
    ['Sparkles', 'ATS Analysis', 'ats'],
  ];
  return (
    <div className="ta-quicklinks">
      {links.map(([icon, label, path]) => (
        <button key={path} type="button" className="ta-quicklink" onClick={() => navigate(`/ta/candidates/${candidateId}/${path}`)}>
          <Icon name={icon} size={18} />
          <span>{label}</span>
          <Icon name="ChevronRight" size={14} />
        </button>
      ))}
    </div>
  );
}
