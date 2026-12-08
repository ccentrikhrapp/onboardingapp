import { supabase } from '../lib/supabase.js';
import { unwrap } from './client.js';

/** HR/admin only in practice — RLS only returns all profiles to staff. */
export function listTAs() {
  return supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('role', 'ta')
    .eq('active', true)
    .order('full_name')
    .then(unwrap);
}

/** Any staff member (RLS: profiles_select_self_or_staff) — used to let an
    admin assign/correct who posted a job, including a historical one from
    before created_by was ever recorded. */
export function listStaffForAttribution() {
  return supabase
    .from('profiles')
    .select('id, full_name, email')
    .in('role', ['ta', 'admin_ta', 'admin'])
    .eq('active', true)
    .order('full_name')
    .then(unwrap);
}

/** Super Admin: how many applications are currently assigned to each TA. */
export async function taWorkloadCounts() {
  const rows = await supabase
    .from('applications')
    .select('assigned_ta_id')
    .not('assigned_ta_id', 'is', null)
    .neq('status', 'DRAFT')
    .then(unwrap);
  const counts = {};
  for (const r of rows || []) counts[r.assigned_ta_id] = (counts[r.assigned_ta_id] || 0) + 1;
  return counts;
}
