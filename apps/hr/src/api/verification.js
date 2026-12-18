import { supabase } from '../lib/supabase.js';
import { unwrap, callFn } from './client.js';

const COLUMNS =
  'id, source_application_id, source_document_id, candidate_name, candidate_email, ' +
  'job_title, application_code, requirement_name, requirement_key, version, status, ' +
  'hr_remarks, reviewed_by, reviewed_at, created_at, updated_at, kind, reason, requirement_class';

/** The verification queue — every pre-offer document HR can act on. */
export function listVerifications() {
  return supabase.from('document_verifications').select(COLUMNS).order('created_at', { ascending: false }).then(unwrap);
}

export function listVerificationsForApplication(sourceApplicationId) {
  return supabase
    .from('document_verifications')
    .select(COLUMNS)
    .eq('source_application_id', sourceApplicationId)
    .order('requirement_name')
    .then(unwrap);
}

/** The file lives in the recruitment project's storage — this proxies a signed URL from there. */
export async function getVerificationDocumentUrl(sourceDocumentId) {
  // files: every current part of a multi-file document (e.g. Aadhaar front + back).
  const { url, fileName, files } = await callFn('get-document-url', { body: { sourceDocumentId } });
  return { url, fileName, files: files || [] };
}

export function getVerificationHistory(documentVerificationId) {
  return supabase
    .from('document_verification_events')
    .select('*')
    .eq('document_verification_id', documentVerificationId)
    .order('created_at', { ascending: true })
    .then(unwrap);
}

/** What applies to this candidate and how far along it is (employment type, previous employers, counts) — pushed from recruitment. */
export async function getVerificationSummary(sourceApplicationId) {
  const rows = await supabase.from('verification_summaries').select('*').eq('source_application_id', sourceApplicationId).limit(1).then(unwrap);
  return rows?.[0] || null;
}

/** Permanently deletes every document_verifications row (and its event
    history) for this candidate's application — Super Admin always, HR only
    while the delete-access toggle is on (migration
    20261218110000_hr_delete_access.sql enforces both server-side). */
export function deletePreOfferCandidate(sourceApplicationId) {
  return supabase.rpc('delete_pre_offer_candidate', { p_application_id: sourceApplicationId }).then(unwrap);
}
