import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Icon from '../../components/common/Icon.jsx';
import TAHeader from '../../components/ta/TAHeader.jsx';
import Card from '../../components/ta/Card.jsx';
import Button from '../../components/ta/Button.jsx';
import Tag from '../../components/ta/Tag.jsx';
import EmptyState from '../../components/ta/EmptyState.jsx';
import { Field, Input, Select, Textarea } from '../../components/ta/Field.jsx';
import PipelineFormModal from '../../components/ta/PipelineFormModal.jsx';
import MoveToJobModal from '../../components/ta/MoveToJobModal.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { listPipelineCandidates, setPipelineArchived, listPipelineActivities, addPipelineActivity } from '../../api/pipeline.js';
import { formatDate, formatDateTime, formatCurrencyINR, initialsOf, avatarToneOf } from '../../utils/format.js';
import { pipelineStatus, PIPELINE_STATUS_TONE, daysUntil, REMINDER_WINDOW_DAYS } from '../../utils/pipelineForm.js';
import { SkeletonBlock, SkeletonLine } from '../../components/common/States.jsx';

const ACTIVITY_TYPES = ['Note', 'Follow-up', 'Call', 'Email', 'Interview Discussion', 'Job Discussion', 'Candidate Update', 'Status Update', 'Other'];
const ICONS = {
  Added: 'UserPlus', Imported: 'UploadCloud', Note: 'StickyNote', 'Follow-up': 'CalendarClock', Call: 'Phone', Email: 'Mail',
  'Interview Discussion': 'MessagesSquare', 'Job Discussion': 'Briefcase', 'Candidate Update': 'UserRoundCog', 'Status Update': 'Flag', Other: 'Circle',
};
const TITLES = { Added: 'Candidate added to Pipeline', Imported: 'Candidate imported to Pipeline' };
// A compact dropdown, not a row of buttons that wraps across several lines
// and crowds out the actual activity records below it.
const FILTERS = [
  { key: 'all', label: 'All Activity', match: () => true },
  { key: 'notes', label: 'Notes', match: (t) => t === 'Note' },
  { key: 'followups', label: 'Follow-ups', match: (t) => t === 'Follow-up' },
  { key: 'calls', label: 'Calls', match: (t) => t === 'Call' },
  { key: 'emails', label: 'Emails', match: (t) => t === 'Email' },
  { key: 'jobs', label: 'Job Discussions', match: (t) => t === 'Job Discussion' },
  { key: 'status', label: 'Status Updates', match: (t) => ['Status Update', 'Added', 'Imported'].includes(t) },
];

function Info({ label, children }) {
  return (
    <div className="ta-info__item">
      <span className="ta-info__label">{label}</span>
      <span className="ta-info__value">{children ?? 'Not provided'}</span>
    </div>
  );
}

/* A subtle section heading + divider inside the single Candidate
   Information card — distinct logical groups, not a separate oversized
   card/tile per category. */
function InfoSection({ title, children }) {
  return (
    <div className="ta-infosection">
      <h4 className="ta-infosection__title">{title}</h4>
      <div className="ta-info" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {children}
      </div>
    </div>
  );
}

function ActivityItem({ a }) {
  const [open, setOpen] = useState(false);
  const long = (a.note || '').length > 160;
  const when = formatDateTime(a.createdAt);
  return (
    <li>
      <span className="ta-timeline__dot" />
      <div>
        <div className="ta-cell-strong" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name={ICONS[a.type] || 'Circle'} size={13} /> {TITLES[a.type] || a.type}
        </div>
        <div className="ta-cell-sub">{when} · {a.by}</div>
        {a.note && (
          <div className="ta-cell-sub" style={{ marginTop: 3, color: 'var(--ta-text-soft)', whiteSpace: 'pre-wrap' }}>
            {long && !open ? `${a.note.slice(0, 160)}…` : a.note}
            {long && <> <button className="ta-link" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Show more'}</button></>}
          </div>
        )}
        {a.followUpDate && <div className="ta-cell-sub">Follow up on {formatDate(a.followUpDate)}</div>}
      </div>
    </li>
  );
}

/* The dedicated Pipeline Details page — reached directly from the
   Pipeline Candidates table (the arrow in each row), so it carries the
   same sections the old side drawer showed: candidate info, availability,
   and the activity timeline, plus the move / edit / archive actions. */
export default function PipelineDetailsPage() {
  const { candidateId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { role } = useApp();
  const isSuperAdmin = role === 'admin';

  const [rows, setRows] = useState(null);
  const [activities, setActivities] = useState(null);
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ type: 'Note', note: '', followUpDate: '' });
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);

  const load = () =>
    listPipelineCandidates()
      .then((list) => setRows(list))
      .catch(() => { setRows([]); toast.error('Could not load pipeline candidates.'); });

  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const c = (rows || []).find((r) => r.id === candidateId) || null;

  const loadActivities = () => listPipelineActivities(candidateId).then(setActivities).catch(() => setActivities([]));
  useEffect(() => {
    setActivities(null);
    setFilter('all');
    setAdding(false);
    loadActivities();
    // eslint-disable-next-line
  }, [candidateId]);

  if (rows !== null && !c) {
    return (
      <EmptyState icon="Users" title="Pipeline candidate not found" message="This candidate may have been removed."
        action={<Button variant="ghost" onClick={() => navigate('/ta/pipeline')}>Back to pipeline</Button>} />
    );
  }

  const status = c ? pipelineStatus(c) : null;
  const due = status === 'Reminder Due';
  const days = c ? daysUntil(c.expectedAvailability) : 0;

  const toggleArchive = async () => {
    const archive = c.status !== 'archived';
    try {
      await setPipelineArchived(c.id, archive);
      toast.success(archive ? 'Candidate archived.' : 'Candidate restored to the pipeline.');
      load();
    } catch (err) {
      toast.error(err.message || 'Could not update this candidate.');
    }
  };

  const openAdd = () => {
    setForm({ type: due ? 'Follow-up' : 'Note', note: '', followUpDate: '' });
    setAdding(true);
  };

  const saveActivity = async () => {
    if (!form.note.trim()) { toast.error('Add a note for this activity.'); return; }
    setSaving(true);
    try {
      await addPipelineActivity(c.id, form);
      setAdding(false);
      await loadActivities();
      if (form.followUpDate) load();
      toast.success('Activity saved.');
    } catch (err) {
      toast.error(err.message || 'Could not save the activity.');
    } finally {
      setSaving(false);
    }
  };

  const shown = (activities || []).filter((a) => FILTERS.find((f) => f.key === filter).match(a.type));

  return (
    <>
      <TAHeader backTo="/ta/pipeline" backLabel="Pipeline" />

      {!c ? (
        <div style={{ padding: 24 }}><SkeletonBlock lines={3} /></div>
      ) : (
        <>
          <Card bodyStyle={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18, flexWrap: 'wrap' }}>
              <span className={`ta-avatar ta-avatar--${avatarToneOf(c.name)}`} style={{ width: 46, height: 46, fontSize: 16, flexShrink: 0 }}>
                {initialsOf(c.name)}
              </span>
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong className="ta-profile-name" style={{ fontSize: 20 }}>{c.name}</strong>
                  <span className={`ta-statuspill ta-statuspill--${PIPELINE_STATUS_TONE[status]}`}>{status}</span>
                </div>
                <div className="ta-cell-sub" style={{ marginTop: 2 }}>
                  {c.position} at {c.organisation}
                </div>
                <div className="ta-profile-meta" style={{ marginTop: 6 }}>
                  <span><Icon name="Hash" size={12} /> {c.code}</span>
                  {c.currentLocation && <span><Icon name="MapPin" size={12} /> {c.currentLocation}</span>}
                  <span><Icon name="Briefcase" size={12} /> {c.totalExp} yrs experience</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {c.status === 'active' && <Button icon="ArrowRightLeft" onClick={() => setMoving(true)}>Move to Job Candidate</Button>}
                {c.status !== 'moved' && <Button variant="ghost" icon="Pencil" onClick={() => setEditing(true)}>Edit Profile</Button>}
                {isSuperAdmin && c.status !== 'moved' && (
                  <Button variant="ghost" icon={c.status === 'archived' ? 'ArchiveRestore' : 'Archive'} onClick={toggleArchive}>
                    {c.status === 'archived' ? 'Restore' : 'Archive'}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <div style={{ height: 14 }} />

          {c.status === 'moved' && (
            <div className="ta-note ta-note--ok" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, marginBottom: 16 }}>
              <strong>Moved to Job Candidate</strong>
              <span>Job: {c.movedJobTitle || '—'} · Moved on {formatDate(c.movedAt)} · By {c.movedByName || '—'}</span>
              {c.movedApplicationId && (
                <button className="ta-link" onClick={() => navigate(`/ta/candidates/${c.movedApplicationId}`)}>View Job Candidate</button>
              )}
            </div>
          )}

          {due && (
            <div className="ta-note ta-note--warn" style={{ marginBottom: 16 }}>
              <Icon name="BellRing" size={15} />
              <span>{days < 0 ? `Was expected to be available ${-days} day${-days === 1 ? '' : 's'} ago` : days === 0 ? 'Expected to be available today' : `Available in ${days} day${days === 1 ? '' : 's'}`} — a good time to follow up.</span>
            </div>
          )}

          <div className="ta-detail-grid">
            <div className="ta-stack">
              <Card title="Candidate Information">
                <InfoSection title="Personal & Contact">
                  <Info label="Email">{c.email}</Info>
                  <Info label="Phone">{c.phone}</Info>
                  <Info label="Current Location">{c.currentLocation}</Info>
                </InfoSection>

                <InfoSection title="Professional Information">
                  <Info label="Current Designation">{c.position}</Info>
                  <Info label="Current Organisation">{c.organisation}</Info>
                  <Info label="Total Experience">{c.totalExp} yrs</Info>
                  <Info label="Relevant Experience">{c.relevantExp} yrs</Info>
                </InfoSection>

                <InfoSection title="Compensation & Availability">
                  <Info label="Current CTC">{formatCurrencyINR(c.currentCtc)}</Info>
                  <Info label="Expected CTC">{formatCurrencyINR(c.expectedCtc)}</Info>
                  <Info label="Notice Period">{c.noticeDays} day{c.noticeDays === 1 ? '' : 's'}</Info>
                  <Info label="Offer in Hand">{c.offerInHand ? 'Yes' : 'No'}</Info>
                  <Info label="Expected Availability">{formatDate(c.expectedAvailability)}</Info>
                  <Info label="Preferred Hiring Location">{c.hiringLocation}</Info>
                </InfoSection>

                <InfoSection title="Follow-up Information">
                  <Info label="Next Follow-up">{c.nextFollowUpDate ? formatDate(c.nextFollowUpDate) : 'None set'}</Info>
                  <Info label="Reminder">{days <= REMINDER_WINDOW_DAYS && c.status === 'active' ? (c.reminderDismissedAt ? 'Dismissed' : 'Due') : 'Not yet due'}</Info>
                  <Info label="Current Pipeline Status">{status}</Info>
                </InfoSection>

                <InfoSection title="Record Information">
                  <Info label="Added by">{c.createdByName}</Info>
                  <Info label="Created on">{formatDate(c.createdAt)}</Info>
                  <Info label="Last updated">{c.updatedAt ? formatDate(c.updatedAt) : 'Not provided'}</Info>
                </InfoSection>
              </Card>
            </div>

            <Card
              title="Activity Timeline"
              action={!adding && <Button variant="ghost" icon="Plus" onClick={openAdd}>Add Activity</Button>}
            >
              {adding && (
                <div className="ta-note ta-note--info" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <Field label="Activity Type">
                      <Select value={form.type} options={ACTIVITY_TYPES} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))} />
                    </Field>
                    <Field label="Next follow-up date" hint="Optional">
                      <Input type="date" value={form.followUpDate} onChange={(e) => setForm((f) => ({ ...f, followUpDate: e.target.value }))} />
                    </Field>
                  </div>
                  <Field label="Activity Note" required>
                    <Textarea rows={3} placeholder="Add your note..." value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
                  </Field>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <Button variant="ghost" onClick={() => setAdding(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={saveActivity} disabled={saving}>{saving ? 'Saving…' : 'Save Activity'}</Button>
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 10, maxWidth: 220 }}>
                <Select value={filter} options={FILTERS.map((f) => ({ value: f.key, label: f.label }))} onChange={(e) => setFilter(e.target.value)} />
              </div>

              {activities === null ? (
                <SkeletonLine width="50%" />
              ) : shown.length === 0 ? (
                <div className="ta-cell-sub">No activity{filter === 'all' ? ' yet' : ' of this type'}.</div>
              ) : (
                <ol className="ta-timeline">{shown.map((a) => <ActivityItem key={a.id} a={a} />)}</ol>
              )}
            </Card>
          </div>
        </>
      )}

      {editing && c && (
        <PipelineFormModal
          open
          candidate={c}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); load(); }}
        />
      )}

      {moving && c && (
        <MoveToJobModal
          open
          candidate={c}
          onClose={() => setMoving(false)}
          onMoved={load}
        />
      )}
    </>
  );
}
