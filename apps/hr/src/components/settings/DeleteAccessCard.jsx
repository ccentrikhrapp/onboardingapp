import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ROLES } from '../../constants/roles.js';

// Super Admin only — a single org-wide switch that grants or revokes a
// plain HR user's ability to permanently delete pre-offer candidates,
// onboarding cases and employee records. Mirrors the recruitment app's
// DeleteAccessCard; the actual enforcement lives in RLS/RPC (see migration
// 20261218110000_hr_delete_access.sql) so this card can only ever
// reflect/change what the database already allows.
export default function DeleteAccessCard() {
  const { role, hrCanDelete, setHrDeleteEnabled } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  if (role !== ROLES.ADMIN) return null;

  const toggle = async () => {
    const next = !hrCanDelete;
    setSaving(true);
    try {
      await setHrDeleteEnabled(next);
      toast.success(next
        ? 'HR users can now delete pre-offer candidates, onboarding cases and employees.'
        : 'HR users can no longer delete pre-offer candidates, onboarding cases or employees.');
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
    <section style={card} aria-label="HR delete access settings">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>HR delete access</span>
            <span style={hrCanDelete ? pillOn : pillOff}>{hrCanDelete ? 'Enabled' : 'Disabled'}</span>
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#6b7280' }}>
            Let HR users permanently delete pre-offer candidates, onboarding cases and employee
            records. Super Admins can always delete, regardless of this setting.
          </p>
        </div>

        <button
          role="switch" aria-checked={hrCanDelete} aria-label="Allow HR users to delete data"
          onClick={toggle} disabled={saving} style={switchTrack(hrCanDelete)}
        >
          <span style={switchThumb(hrCanDelete)} />
        </button>
      </div>
    </section>
  );
}
