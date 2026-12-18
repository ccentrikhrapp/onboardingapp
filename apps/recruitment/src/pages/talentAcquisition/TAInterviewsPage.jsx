import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Card from '../../components/ta/Card.jsx';
import Icon from '../../components/common/Icon.jsx';
import { listInterviewRoundsInRange } from '../../api/interviews.js';
import { initialsOf } from '../../utils/format.js';
import ScheduleFromCalendarModal from '../../components/workflow/ScheduleFromCalendarModal.jsx';

const DAY_MS = 24 * 60 * 60 * 1000;
const GRID_START_HOUR = 9;
const GRID_END_HOUR = 18;
const GRID_MINUTES = (GRID_END_HOUR - GRID_START_HOUR) * 60;
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function startOfWeek(d) {
  const date = new Date(d);
  const day = (date.getDay() + 6) % 7; // Monday = 0
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - day);
  return date;
}
function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function addDays(d, n) {
  return new Date(d.getTime() + n * DAY_MS);
}
function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/* Platform -> the existing pastel tag tone, reused as-is rather than
   inventing new colors (coral stays the one brand accent, per the
   dashboard-reskin discussion — this just borrows the same tone system
   every status badge in the app already uses). */
function toneOf(round) {
  if (round.meeting_type === 'in_person') return 'teal';
  if (round.meeting_platform === 'teams') return 'violet';
  if (round.meeting_platform === 'google_meet') return 'blue';
  return 'grey';
}

function candidateName(r) {
  return `${r.applications?.candidates?.first_name || ''} ${r.applications?.candidates?.last_name || ''}`.trim() || 'Candidate';
}

function EventCard({ round, style, onClick }) {
  const panelists = (round.interview_assignments || []).map((a) => a.interview_panelists).filter(Boolean);
  const tone = toneOf(round);
  const when = new Date(round.scheduled_at);
  const cancelled = round.status === 'cancelled';
  return (
    <button
      type="button"
      className={`ta-ievent ta-ievent--${tone}${cancelled ? ' is-cancelled' : ''}`}
      style={style}
      onClick={onClick}
      title={`${round.name} — ${candidateName(round)}`}
    >
      <span className="ta-ievent__time">{when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
      <span className="ta-ievent__title">{round.name}</span>
      <span className="ta-ievent__sub">{candidateName(round)}</span>
      {panelists.length > 0 && (
        <span className="ta-ievent__avatars">
          {panelists.slice(0, 3).map((p, i) => (
            <span key={p.email || i} className="ta-avatar ta-avatar--sm">{initialsOf(p.name)}</span>
          ))}
        </span>
      )}
    </button>
  );
}

/* Full month view — same date math as MiniMonth but larger, and showing an
   event-count badge per day instead of just a dot, since this is the
   primary view rather than a side-panel picker. Clicking a day selects it
   (updates the Selected Day panel) without forcing a view switch. */
function MonthGrid({ month, selected, today, onPick, countByDay }) {
  const first = startOfMonth(month);
  const firstWeekday = (first.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="ta-monthgrid">
      <div className="ta-monthgrid__dow">
        {DAY_LABELS.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="ta-monthgrid__grid">
        {cells.map((d, i) => {
          if (!d) return <span key={`blank-${i}`} className="ta-monthgrid__cell is-blank" />;
          const count = countByDay.get(d.toDateString()) || 0;
          return (
            <button
              type="button" key={d.toISOString()}
              className={`ta-monthgrid__cell${sameDay(d, selected) ? ' is-selected' : ''}${sameDay(d, today) ? ' is-today' : ''}`}
              onClick={() => onPick(d)}
            >
              <span className="ta-monthgrid__num">{d.getDate()}</span>
              {count > 0 && <span className="ta-monthgrid__count">{count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MiniMonth({ month, selected, onPick, onPrevMonth, onNextMonth, markedDays }) {
  const first = startOfMonth(month);
  const firstWeekday = (first.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));

  return (
    <div className="ta-minical">
      <div className="ta-minical__head">
        <span className="ta-cell-strong">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <span style={{ display: 'flex', gap: 2 }}>
          <button type="button" className="ta-iconbtn" onClick={onPrevMonth} aria-label="Previous month"><Icon name="ChevronLeft" size={15} /></button>
          <button type="button" className="ta-iconbtn" onClick={onNextMonth} aria-label="Next month"><Icon name="ChevronRight" size={15} /></button>
        </span>
      </div>
      <div className="ta-minical__dow">
        {DAY_LABELS.map((d) => <span key={d}>{d[0]}</span>)}
      </div>
      <div className="ta-minical__grid">
        {cells.map((d, i) => {
          if (!d) return <span key={`blank-${i}`} />;
          const isSelected = sameDay(d, selected);
          const hasEvents = markedDays.has(d.toDateString());
          return (
            <button
              key={d.toISOString()}
              type="button"
              className={`ta-minical__day${isSelected ? ' is-selected' : ''}${hasEvents ? ' has-events' : ''}`}
              onClick={() => onPick(d)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* A week-at-a-glance view of every interview round across every candidate
   the caller can see (RLS already scopes this the same way the Dashboard's
   "Upcoming Interviews" card does), plus flat Upcoming/Past lists for
   anything outside the current week. No calendar library — this app does
   all date math natively everywhere else, so the grid is hand-built to
   match that convention instead of pulling in a new dependency. */
export default function TAInterviewsPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('calendar'); // calendar | upcoming | past
  const [calendarView, setCalendarView] = useState('week'); // week | day | month
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [miniMonth, setMiniMonth] = useState(() => startOfMonth(new Date()));
  const [rounds, setRounds] = useState(null); // null = loading
  const [selectedDay, setSelectedDay] = useState(() => new Date());
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRounds(null);
    let from;
    let to;
    if (activeTab === 'calendar') {
      if (calendarView === 'day') { from = new Date(selectedDay); from.setHours(0, 0, 0, 0); to = addDays(from, 1); }
      else if (calendarView === 'month') { from = startOfMonth(miniMonth); to = new Date(miniMonth.getFullYear(), miniMonth.getMonth() + 1, 1); }
      else { from = weekStart; to = addDays(weekStart, 7); }
    } else if (activeTab === 'upcoming') {
      from = new Date();
      to = addDays(new Date(), 90);
    } else {
      from = addDays(new Date(), -365);
      to = new Date();
    }
    listInterviewRoundsInRange(from.toISOString(), to.toISOString())
      .then((list) => { if (!cancelled) setRounds(activeTab === 'past' ? [...list].reverse() : list); })
      .catch(() => { if (!cancelled) setRounds([]); });
    return () => { cancelled = true; };
  }, [activeTab, calendarView, weekStart, selectedDay, miniMonth, refreshKey]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const gridDays = calendarView === 'day' ? [selectedDay] : weekDays;

  const roundsByDay = useMemo(() => {
    const map = new Map();
    for (const r of rounds || []) {
      const key = new Date(r.scheduled_at).toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    return map;
  }, [rounds]);

  const markedDays = useMemo(() => new Set((rounds || []).map((r) => new Date(r.scheduled_at).toDateString())), [rounds]);

  const countByDay = useMemo(() => {
    const map = new Map();
    for (const [key, list] of roundsByDay) map.set(key, list.length);
    return map;
  }, [roundsByDay]);

  const selectedDayRounds = useMemo(
    () => (roundsByDay.get(selectedDay.toDateString()) || []).slice().sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)),
    [roundsByDay, selectedDay]
  );

  const goToCandidate = (r) => navigate(`/ta/candidates/${r.application_id}`);

  const hourRows = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);

  return (
    <>
      <TAHeader title="Interview" subtitle="Schedule, conduct, and track interviews across all your candidates." />

      <div className="ta-btnrow" style={{ marginBottom: 14 }}>
        {[
          { key: 'calendar', label: 'Calendar', icon: 'CalendarDays' },
          { key: 'upcoming', label: 'Upcoming', icon: 'Clock' },
          { key: 'past', label: 'Past', icon: 'History' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`ta-btn ta-btn--sm${activeTab === t.key ? '' : ' ta-btn--ghost'}`}
            onClick={() => setActiveTab(t.key)}
          >
            <Icon name={t.icon} size={14} /> {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'calendar' ? (
        <div className="ta-icalendar">
          <div className="ta-icalendar__side">
            <MiniMonth
              month={miniMonth}
              selected={selectedDay}
              markedDays={markedDays}
              onPick={(d) => { setWeekStart(startOfWeek(d)); setMiniMonth(startOfMonth(d)); setSelectedDay(d); }}
              onPrevMonth={() => setMiniMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
              onNextMonth={() => setMiniMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
            />

            <Card
              title={selectedDay.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
              action={<button type="button" className="ta-btn ta-btn--sm" onClick={() => setScheduleOpen(true)}><Icon name="Plus" size={13} /> Schedule</button>}
            >
              {selectedDayRounds.length === 0 ? (
                <p className="ta-cell-mute">No interviews scheduled for this date.</p>
              ) : (
                <div className="ta-stack" style={{ gap: 2 }}>
                  {selectedDayRounds.map((r) => {
                    const when = new Date(r.scheduled_at);
                    return (
                      <button key={r.id} type="button" className="ta-upcoming-row" onClick={() => goToCandidate(r)}>
                        <span className="ta-upcoming-row__time">{when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="grow" style={{ minWidth: 0 }}>
                          <span className="ta-cell-strong" style={{ display: 'block' }}>{candidateName(r)}</span>
                          <span className="ta-cell-sub">{r.name}{r.applications?.jobs?.title ? ` · ${r.applications.jobs.title}` : ''}</span>
                        </span>
                        <span className={`ta-tag ta-tag--${r.status === 'cancelled' ? 'red' : toneOf(r)}`}>{r.status}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <Card
            className="ta-icalendar__main"
            title={
              calendarView === 'day'
                ? selectedDay.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                : calendarView === 'month'
                  ? miniMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
                  : `${weekDays[0].toLocaleDateString(undefined, { month: 'long', day: 'numeric' })} – ${weekDays[6].toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`
            }
            action={(
              <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span className="ta-btnrow">
                  {['week', 'day', 'month'].map((v) => (
                    <button
                      key={v} type="button"
                      className={`ta-btn ta-btn--sm${calendarView === v ? '' : ' ta-btn--ghost'}`}
                      onClick={() => setCalendarView(v)}
                    >
                      {v[0].toUpperCase() + v.slice(1)}
                    </button>
                  ))}
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button" className="ta-iconbtn" aria-label="Previous"
                    onClick={() => {
                      if (calendarView === 'day') setSelectedDay((d) => { const n = addDays(d, -1); setWeekStart(startOfWeek(n)); return n; });
                      else if (calendarView === 'month') setMiniMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1));
                      else setWeekStart((w) => addDays(w, -7));
                    }}
                  ><Icon name="ChevronLeft" size={16} /></button>
                  <button
                    type="button" className="ta-btn ta-btn--ghost ta-btn--sm"
                    onClick={() => {
                      const now = new Date();
                      setSelectedDay(now); setWeekStart(startOfWeek(now)); setMiniMonth(startOfMonth(now));
                    }}
                  >Today</button>
                  <button
                    type="button" className="ta-iconbtn" aria-label="Next"
                    onClick={() => {
                      if (calendarView === 'day') setSelectedDay((d) => { const n = addDays(d, 1); setWeekStart(startOfWeek(n)); return n; });
                      else if (calendarView === 'month') setMiniMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1));
                      else setWeekStart((w) => addDays(w, 7));
                    }}
                  ><Icon name="ChevronRight" size={16} /></button>
                </span>
              </span>
            )}
          >
            {rounds === null ? (
              <p className="ta-cell-mute">Loading…</p>
            ) : calendarView === 'month' ? (
              <MonthGrid
                month={miniMonth} selected={selectedDay} today={new Date()}
                countByDay={countByDay}
                onPick={(d) => { setSelectedDay(d); setWeekStart(startOfWeek(d)); }}
              />
            ) : (
              <div className="ta-weekgrid" style={calendarView === 'day' ? { gridTemplateColumns: '56px minmax(300px, 1fr)' } : undefined}>
                <div className="ta-weekgrid__corner" />
                {gridDays.map((d) => (
                  <button
                    type="button" key={d.toISOString()}
                    className={`ta-weekgrid__daycol-head${sameDay(d, new Date()) ? ' is-today' : ''}${sameDay(d, selectedDay) ? ' is-selected' : ''}`}
                    onClick={() => setSelectedDay(d)}
                  >
                    <span className="ta-cell-sub">{DAY_LABELS[(d.getDay() + 6) % 7]}</span>
                    <span className="ta-cell-strong">{d.getDate()}</span>
                  </button>
                ))}

                <div className="ta-weekgrid__hours">
                  {hourRows.map((h) => (
                    <div key={h} className="ta-weekgrid__hour">
                      {h % 12 === 0 ? 12 : h % 12}{h < 12 ? 'am' : 'pm'}
                    </div>
                  ))}
                </div>
                {gridDays.map((d) => (
                  <div key={d.toISOString()} className="ta-weekgrid__daycol">
                    {hourRows.map((h) => <div key={h} className="ta-weekgrid__slot" />)}
                    {(roundsByDay.get(d.toDateString()) || []).map((r) => {
                      const when = new Date(r.scheduled_at);
                      const minutesFromStart = (when.getHours() - GRID_START_HOUR) * 60 + when.getMinutes();
                      const top = Math.max(0, (minutesFromStart / GRID_MINUTES) * 100);
                      const height = Math.max(6, ((r.duration_minutes || 30) / GRID_MINUTES) * 100);
                      return (
                        <EventCard
                          key={r.id}
                          round={r}
                          onClick={() => goToCandidate(r)}
                          style={{ top: `${top}%`, height: `${height}%` }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card title={activeTab === 'upcoming' ? 'Upcoming interviews' : 'Past interviews'}>
          {rounds === null ? (
            <p className="ta-cell-mute">Loading…</p>
          ) : rounds.length === 0 ? (
            <p className="ta-cell-mute">{activeTab === 'upcoming' ? 'Nothing scheduled.' : 'No past interviews yet.'}</p>
          ) : (
            <div className="ta-stack" style={{ gap: 2 }}>
              {rounds.map((r) => {
                const name = candidateName(r);
                const when = new Date(r.scheduled_at);
                return (
                  <button key={r.id} type="button" className="ta-upcoming-row" onClick={() => goToCandidate(r)}>
                    <span className="ta-upcoming-row__time">
                      {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}<br />
                      {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span className="ta-avatar">{initialsOf(name)}</span>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="ta-cell-strong" style={{ display: 'block' }}>{name}</span>
                      <span className="ta-cell-sub">{r.applications?.jobs?.title || r.name}</span>
                    </span>
                    <span className={`ta-tag ta-tag--${toneOf(r)}`}>{r.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <ScheduleFromCalendarModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        initialDate={selectedDay.toISOString().slice(0, 10)}
        onScheduled={() => setRefreshKey((k) => k + 1)}
      />
    </>
  );
}
