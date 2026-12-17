// POST /functions/v1/careers-apply
// Public: lets the company website's own careers page submit an application
// into this system, authenticated with CAREERS_API_KEY (see
// _shared/careersAuth.ts) instead of a candidate's Supabase session — a
// website visitor has no such session to begin with.
//
// Combines two existing patterns rather than inventing a third account
// system: candidate/auth-user provisioning from create-ta-candidate (a
// server-side identity is created or reused by email, never trusting a
// caller-supplied id), and the application workflow from submit-application
// (validation, job/duplicate checks, ATS score, timeline/notify/audit/email
// side effects). Source is 'careers' — this IS the careers page, just hosted
// on a different domain.
//
// Body: {
//   jobId?,
//   personal: { firstName, lastName, email, mobile, currentLocation },
//   professional?, education?, additional?,
//   resume: { fileName, mimeType, base64 }
// }

import { fail, ok, preflight } from "../_shared/http.ts";
import { audit, serviceClient } from "../_shared/supabase.ts";
import { verifyCareersRequest, CAREERS_COMPANIES } from "../_shared/careersAuth.ts";
import { addEvent, notify, queueEmail, siteUrl } from "../_shared/workflow.ts";
import { render } from "../_shared/emailTemplates.ts";
import { computeAtsScore } from "../_shared/ats.ts";
import { phoneOk } from "../_shared/phone.ts";

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Kept in sync by hand with src/utils/validation.js's PHONE_DIGITS_RE/NAME_RE —
// see the same note in submit-application/index.ts.
const nameRe = /^[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*)*$/;

const RESUME_EXT_MIME: Record<string, string[]> = {
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
};
const RESUME_MAX_BYTES = 5 * 1024 * 1024;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail("METHOD", "POST only.", 405);
  if (!verifyCareersRequest(req)) return fail("FORBIDDEN", "Invalid API key.", 403);

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_JSON", "Malformed request body.", 400);
  }

  const personal = body.personal ?? {};
  const fields: Record<string, string> = {};
  if (!personal.firstName?.trim()) fields.firstName = "First name is required.";
  else if (personal.firstName.trim().length > 60 || !nameRe.test(personal.firstName.trim())) {
    fields.firstName = "Enter a valid first name.";
  }
  if (!personal.lastName?.trim()) fields.lastName = "Last name is required.";
  else if (personal.lastName.trim().length > 60 || !nameRe.test(personal.lastName.trim())) {
    fields.lastName = "Enter a valid last name.";
  }
  if (!personal.email?.trim()) fields.email = "Email is required.";
  else if (!emailRe.test(personal.email)) fields.email = "Enter a valid email address.";
  if (!personal.mobile?.trim()) fields.mobile = "Phone number is required.";
  else if (!phoneOk(String(personal.mobile))) fields.mobile = "Enter a valid phone number.";

  const resume = body.resume ?? {};
  const resumeExt = String(resume.fileName ?? "").split(".").pop()?.toLowerCase();
  if (!resume.base64 || !resume.fileName) fields.resume = "A resume is required.";
  else if (!resumeExt || !RESUME_EXT_MIME[resumeExt]) fields.resume = "Please upload a PDF, DOC or DOCX resume.";
  else if (resume.mimeType && !RESUME_EXT_MIME[resumeExt].includes(resume.mimeType)) {
    fields.resume = "This file doesn't look like a valid resume.";
  }
  if (Object.keys(fields).length) {
    return fail("VALIDATION_ERROR", "Please complete the required fields.", 422, fields);
  }

  let resumeBytes: Uint8Array;
  try {
    resumeBytes = Uint8Array.from(atob(String(resume.base64)), (c) => c.charCodeAt(0));
  } catch {
    return fail("VALIDATION_ERROR", "The resume file could not be read.", 422, { resume: "Invalid file data." });
  }
  if (resumeBytes.length === 0) return fail("VALIDATION_ERROR", "That resume file appears to be empty.", 422, { resume: "Empty file." });
  if (resumeBytes.length > RESUME_MAX_BYTES) {
    return fail("VALIDATION_ERROR", "Resume file size exceeds the 5 MB limit.", 422, { resume: "File too large." });
  }

  const email = String(personal.email).trim().toLowerCase();
  const svc = serviceClient();

  // --- job (optional — a general application has none) -------------------
  let job: Record<string, any> | null = null;
  if (body.jobId) {
    const { data: jobRow } = await svc
      .from("jobs")
      .select("id, title, status, company, deadline, application_limit, experience, description, responsibilities, required_skills, preferred_skills, qualifications")
      .eq("id", body.jobId)
      .maybeSingle();
    if (!jobRow) return fail("JOB_NOT_FOUND", "That role could not be found.", 404);
    // Shared by both company career sites (see careers-jobs) — never accept
    // an application against a job id for an unclassified/unknown company,
    // even if the website's own listing was bypassed.
    if (!CAREERS_COMPANIES.includes(jobRow.company)) {
      return fail("JOB_NOT_FOUND", "That role could not be found.", 404);
    }
    const pastDeadline = jobRow.deadline && new Date(jobRow.deadline) < new Date(new Date().toDateString());
    if (jobRow.status !== "published" || pastDeadline) {
      return fail("JOB_CLOSED", "This role is no longer accepting applications.", 410);
    }
    if (jobRow.application_limit != null) {
      const { count } = await svc
        .from("applications")
        .select("id", { count: "exact", head: true })
        .eq("job_id", jobRow.id)
        .neq("status", "DRAFT");
      if ((count ?? 0) >= jobRow.application_limit) {
        return fail("APPLICATION_LIMIT_REACHED", "This role has reached its application limit and is no longer accepting applications.", 410);
      }
    }
    job = jobRow;
  }

  // --- resolve/claim the candidate's auth identity ------------------------
  // Mirrors create-ta-candidate: an email already registered is always
  // reused (Supabase rejects a second account on the same email outright),
  // never trusting anything the caller claims about identity beyond email.
  const { data: existingCandidate } = await svc
    .from("candidates")
    .select("id, profile_id, email")
    .ilike("email", email)
    .maybeSingle();

  let profileId: string;
  let createdUserId: string | null = null;
  const rollback = async () => { if (createdUserId) await svc.auth.admin.deleteUser(createdUserId); };

  if (existingCandidate) {
    profileId = existingCandidate.profile_id;
  } else {
    const { data: created, error: createErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: `${personal.firstName} ${personal.lastName}`.trim() },
    });
    if (createErr || !created?.user) {
      return fail("USER_CREATE_FAILED", createErr?.message ?? "Could not create the candidate's account.", 500);
    }
    profileId = created.user.id;
    createdUserId = created.user.id;
  }

  // --- candidate record ----------------------------------------------------
  const { data: candidate, error: candErr } = await svc
    .from("candidates")
    .upsert(
      {
        profile_id: profileId,
        first_name: personal.firstName,
        last_name: personal.lastName,
        email,
        phone: personal.mobile,
        current_location: personal.currentLocation ?? null,
        linkedin_url: body.additional?.linkedin ?? null,
        portfolio_url: body.additional?.portfolio ?? null,
      },
      { onConflict: "profile_id" },
    )
    .select("id, candidate_code")
    .single();
  if (candErr || !candidate) {
    await rollback();
    return fail("DB_ERROR", "Could not save your candidate profile.", 500);
  }

  // --- duplicate guard -----------------------------------------------------
  if (job) {
    const { data: existing } = await svc
      .from("applications")
      .select("id")
      .eq("candidate_id", candidate.id)
      .eq("job_id", job.id)
      .neq("status", "DRAFT")
      .maybeSingle();
    if (existing) {
      await rollback();
      return fail("DUPLICATE_APPLICATION", "You have already applied for this role.", 409);
    }
  }

  // --- application-stage document requirements ----------------------------
  // The website only collects a resume today — any mandatory application-stage
  // document the admin configures beyond that can't be fulfilled from here,
  // so it's surfaced as a field error rather than silently skipped.
  const { data: requirements } = await svc
    .from("document_requirements")
    .select("id, key, name, requirement_class")
    .eq("stage", "application")
    .eq("active", true);
  const docFields: Record<string, string> = {};
  for (const r of requirements ?? []) {
    if (r.requirement_class === "conditional" || r.requirement_class === "optional") continue;
    docFields[`doc_${r.key}`] = `${r.name} is required but can't be submitted from this integration yet.`;
  }
  if (Object.keys(docFields).length) {
    await rollback();
    return fail("VALIDATION_ERROR", "This role needs documents the careers site can't collect yet.", 422, docFields);
  }

  // --- upload the resume ----------------------------------------------------
  const safeFileName = String(resume.fileName).replace(/[^A-Za-z0-9._-]/g, "_");
  const objectPath = `${profileId}/${Date.now()}-${safeFileName}`;
  const { error: uploadErr } = await svc.storage.from("resumes").upload(objectPath, resumeBytes, {
    contentType: resume.mimeType || RESUME_EXT_MIME[resumeExt!][0],
    upsert: false,
  });
  if (uploadErr) {
    await rollback();
    return fail("UPLOAD_FAILED", "Could not save the resume file.", 500);
  }
  const resumePath = `resumes/${objectPath}`;

  // --- ATS score (best effort — never blocks submission) --------------------
  let atsScore = null;
  if (job) {
    try {
      const resumeText = await (await import("../_shared/resumeText.ts")).extractResumeText(resumeBytes, objectPath);
      atsScore = computeAtsScore({
        job: job as any,
        professional: body.professional ?? {},
        education: body.education ?? [],
        resumeText,
      });
    } catch (_e) {
      atsScore = null;
    }
  }

  // --- create the application ------------------------------------------------
  const payload = {
    personal: { ...personal, email },
    professional: body.professional ?? {},
    education: body.education ?? [],
    additional: body.additional ?? {},
    autofilled: [],
    resume_path: resumePath,
    resume_meta: { fileName: resume.fileName, mimeType: resume.mimeType ?? null, sizeBytes: resumeBytes.length },
  };

  const { data: application, error: appErr } = await svc
    .from("applications")
    .insert({
      candidate_id: candidate.id,
      job_id: job?.id ?? null,
      source: "careers",
      status: "SUBMITTED",
      current_version: 1,
      submitted_at: new Date().toISOString(),
      ats_score: atsScore,
      ...payload,
    })
    .select("id, application_code")
    .single();
  if (appErr || !application) {
    await rollback();
    return fail("DB_ERROR", "Could not submit your application. Please try again.", 500);
  }

  await svc.from("application_versions").insert({ application_id: application.id, version: 1, payload });

  // --- side effects (best effort) --------------------------------------------
  const jobTitle = job?.title ?? "General Application";
  const candidateName = `${personal.firstName} ${personal.lastName}`.trim();
  const appLink = siteUrl("/candidate/application");

  await addEvent(svc, {
    application_id: application.id,
    type: "application",
    title: "Application Submitted",
    description: `Candidate applied for ${jobTitle} via the company website.`,
    actor_label: candidateName,
  });

  await notify(svc, {
    recipient_role: "admin",
    title: "New unassigned application",
    message: atsScore
      ? `${candidateName} applied for ${jobTitle} — ATS match ${atsScore.overall}%.`
      : `${candidateName} applied for ${jobTitle}.`,
    type: "application_submitted",
    entity_type: "application",
    entity_id: application.id,
  });

  await audit(svc, {
    actor_label: candidateName,
    action: "application.submit",
    entity_type: "application",
    entity_id: application.id,
    new_state: { status: "SUBMITTED", source: "careers", channel: "careers_website" },
  });

  const mail = render("application_submitted", {
    candidate_name: candidateName,
    job_title: jobTitle,
    application_code: application.application_code,
    application_link: appLink,
  });
  await queueEmail(svc, {
    recipient: email,
    subject: mail.subject,
    body_html: mail.html,
    body_text: mail.text,
    template: "application_submitted",
    entity_type: "application",
    entity_id: application.id,
  });

  return ok({
    applicationId: application.id,
    applicationCode: application.application_code,
    candidateId: candidate.id,
    candidateCode: candidate.candidate_code,
    status: "SUBMITTED",
  });
});
