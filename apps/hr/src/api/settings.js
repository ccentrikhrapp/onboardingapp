import { supabase } from '../lib/supabase.js';
import { ApiError, unwrap } from './client.js';

/* Singleton app-wide settings row (migration 20261218110000_hr_delete_access.sql).
   Reads go through for every signed-in staff member; only Super Admin can
   write — the database refuses the update for anyone else. */

export async function getAppSettings() {
  const row = await supabase.from('app_settings').select('hr_can_delete').eq('id', true).single().then(unwrap);
  return { hrCanDelete: !!row?.hr_can_delete };
}

export async function setHrDeleteEnabled(enabled) {
  const { data: u } = await supabase.auth.getUser();
  const rows = await supabase.from('app_settings')
    .update({ hr_can_delete: enabled, updated_by: u?.user?.id, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('hr_can_delete')
    .then(unwrap);
  if (!rows?.length) throw new ApiError('Only a Super Admin can change this setting.', 'FORBIDDEN');
  return { hrCanDelete: !!rows[0].hr_can_delete };
}
