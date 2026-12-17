// Single source of truth for how pre-offer document requirements are
// grouped into categories — previously duplicated (and able to drift)
// between TADocumentReview and TADocumentVerifyPage.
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

// A document row needs a TA decision right now exactly when it's in one of
// these statuses — same set TADocumentReview already used to decide whether
// to show Approve/Clarify/Reject (see the old `review` flag).
export const ACTION_REQUIRED_STATUSES = ['uploaded', 'cannot_provide'];
export const isActionRequired = (d) => ACTION_REQUIRED_STATUSES.includes(d.status);

// Statuses from which "Mark not applicable" is still a valid call — same
// set the old inline row menu used.
export const MARK_NA_ELIGIBLE_STATUSES = ['requested', 'revision_required', 'rejected', 'cannot_provide', 'uploaded'];
export const canMarkNa = (d) => MARK_NA_ELIGIBLE_STATUSES.includes(d.status);

/* Employment documents repeat the employer's name in every row today. Group
   by employer instead (employer_index when set, else the label, else a
   single implicit group) so the company only appears once, as a heading —
   a row with neither (e.g. the "fresher" employment_history row) comes back
   in its own single-row, unlabeled group. */
export function groupByEmployer(rows) {
  const order = [];
  const map = new Map();
  for (const r of rows) {
    const key = r.employer_index != null ? `i:${r.employer_index}` : r.employer_label ? `l:${r.employer_label}` : `row:${r.id}`;
    if (!map.has(key)) { map.set(key, { label: r.employer_label || null, rows: [] }); order.push(key); }
    map.get(key).rows.push(r);
  }
  return order.map((k) => map.get(k));
}
