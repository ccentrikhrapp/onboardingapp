import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

// TA Head (admin_ta) / Super Admin only — a single org-wide switch that
// grants or revokes a plain TA's ability to delete their own candidates
// (applications), job postings and pipeline candidates. Mirrors
// TeamsSettingsCard's compact single-row layout; the actual enforcement
// lives in RLS (see migration 20261218090000_ta_delete_settings.sql) so
// this card can only ever reflect/change what the database already allows.
export default function DeleteAccessCard() {
  const { role, taCanDelete, setTaDeleteEnabled } = useApp();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  if (role !== 'admin' && role !== 'admin_ta') return null;

  const toggle = async () => {
    const next = !taCanDelete;
    setSaving(true);
    try {
      await setTaDeleteEnabled(next);
      toast.success(next
        ? 'Talent Acquisition users can now delete their own candidates, jobs and pipeline candidates.'
        : 'Talent Acquisition users can no longer delete candidates, jobs or pipeline candidates.');
    } catch (err) {
      toast.error(err.message || 'Could not update this setting.');
    } finally {
      setSaving(false);
    }
  };

  const card = { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: '14px 16px', marginTop: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.03)' };
  const pillOn = { fontSize: 11, fontWeight: 600, color: '#16A34A', background: '#DCFCE7', padding: '2px 8px', borderRadius: 100 };
  const pillOff = { fontSize: 11, fontWeight: 600, color: '#64748B', background: '#F1F5F9', padding: '2px 8px', borderRadius: 100 };
  const switchTrack = (on) => ({
    width: 38, height: 22, borderRadius: 100, position: 'relative', flexShrink: 0,
    background: on ? '#16A34A' : '#CBD5E1', border: 'none', cursor: saving ? 'wait' : 'pointer', padding: 0,
  });
  const switchThumb = (on) => ({
    position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: '50%',
    background: '#fff', transition: 'left 0.15s ease',
  });

  return (
    <section style={card} aria-label="Talent Acquisition delete access settings">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Talent Acquisition delete access</span>
            <span style={taCanDelete ? pillOn : pillOff}>{taCanDelete ? 'Enabled' : 'Disabled'}</span>
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#6b7280' }}>
            Let normal Talent Acquisition users permanently delete candidates, job postings and
            pipeline candidates assigned to them. Talent Acquisition Heads and Super Admins can
            always delete, regardless of this setting.
          </p>
        </div>

        <button
          role="switch" aria-checked={taCanDelete} aria-label="Allow Talent Acquisition users to delete data"
          onClick={toggle} disabled={saving} style={switchTrack(taCanDelete)}
        >
          <span style={switchThumb(taCanDelete)} />
        </button>
      </div>
    </section>
  );
}
