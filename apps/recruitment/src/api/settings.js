import { supabase } from '../lib/supabase.js';
import { ApiError, unwrap } from './client.js';

/* Singleton app-wide settings row (migration 20261218090000_ta_delete_settings.sql).
   Reads go through for every staff member; only admin-tier (Super Admin /
   TA Head) can write — the database refuses the update for anyone else. */

export async function getAppSettings() {
  const row = await supabase.from('app_settings').select('ta_can_delete').eq('id', true).single().then(unwrap);
  return { taCanDelete: !!row?.ta_can_delete };
}

export async function setTaDeleteEnabled(enabled) {
  const { data: u } = await supabase.auth.getUser();
  const rows = await supabase.from('app_settings')
    .update({ ta_can_delete: enabled, updated_by: u?.user?.id, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('ta_can_delete')
    .then(unwrap);
  if (!rows?.length) throw new ApiError('Only a TA Head or Super Admin can change this setting.', 'FORBIDDEN');
  return { taCanDelete: !!rows[0].ta_can_delete };
}
