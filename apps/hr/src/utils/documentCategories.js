// Categorizes HR's pre-offer document_verifications rows by requirement_key.
// The key values are pushed through verbatim from the recruitment app's
// document_requirements.key at handover (see
// apps/hr/supabase/functions/integration-document-submitted), so this list
// mirrors apps/recruitment/src/utils/documentCategories.js's DOCUMENT_CATEGORIES
// — kept as a separate copy, not a shared import, per the two-app
// architecture (no shared runtime code between apps/recruitment and apps/hr).
export const DOCUMENT_CATEGORIES = [
  { key: 'identity', label: 'Identity Proof', reqKeys: ['pan_card', 'aadhaar', 'passport'] },
  { key: 'education', label: 'Education', reqKeys: ['tenth_cert', 'twelfth_cert', 'degree_marksheets'] },
  { key: 'address', label: 'Address Proof', reqKeys: ['address_proof', 'address_proof_permanent'] },
  { key: 'employment', label: 'Employment', reqKeys: ['prev_offer_letter', 'prev_appointment_letter', 'prev_relieving_letter', 'payslips_3m', 'increment_letter', 'employment_history'] },
  { key: 'other', label: 'Other Documents', reqKeys: ['passport_photos', 'cancelled_cheque', 'current_offer_letter', 'name_change_proof'] },
];

export function categoryForKey(reqKey) {
  return DOCUMENT_CATEGORIES.find((c) => c.reqKeys.includes(reqKey)) || null;
}
