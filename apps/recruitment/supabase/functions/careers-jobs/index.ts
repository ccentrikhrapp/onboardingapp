// GET /functions/v1/careers-jobs?company=Ccentrik+Infotech
// Public: each company website's careers page lists its own open roles
// through this, authenticated with CAREERS_API_KEY (see
// _shared/careersAuth.ts) instead of a Supabase session. Published jobs are
// already public under RLS (jobs_select_published), but this gives each
// website one stable, curated shape instead of a raw PostgREST query it
// would have to keep in sync with the schema — and keeps internal columns
// (created_by, draft/closed rows) out of what an external site can see.
//
// `company` defaults to Ccentrik Infotech so the existing Infotech site
// integration keeps working unchanged; Ccentrik Global's site passes
// `?company=Ccentrik Global` to get its own listing instead.

import { fail, ok, preflight } from "../_shared/http.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { verifyCareersRequest, CAREERS_COMPANIES } from "../_shared/careersAuth.ts";
import { istTodayDateString } from "../_shared/workflow.ts";

const COLUMNS =
  "id, job_code, title, department, location, work_mode, employment_type, " +
  "experience, description, responsibilities, required_skills, preferred_skills, " +
  "qualifications, benefits, deadline, created_at";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "GET") return fail("METHOD", "GET only.", 405);
  if (!verifyCareersRequest(req)) return fail("FORBIDDEN", "Invalid API key.", 403);

  const company = new URL(req.url).searchParams.get("company") || "Ccentrik Infotech";
  if (!CAREERS_COMPANIES.includes(company as any)) {
    return fail("INVALID_COMPANY", "Unknown company.", 400);
  }

  const svc = serviceClient();
  // Same same-day (IST business timezone) cutoff submit-application uses, so
  // a job doesn't disappear from the listing hours before the nightly
  // close_expired_jobs cron would have archived it, nor stay listed past its
  // own deadline.
  const today = istTodayDateString();
  const { data: jobs, error } = await svc
    .from("jobs")
    .select(COLUMNS)
    .eq("status", "published")
    // Each site only ever sees its own company's jobs — a not-yet-classified
    // job (company = null) never appears here, even if published.
    .eq("company", company)
    .or(`deadline.is.null,deadline.gte.${today}`)
    .order("created_at", { ascending: false });
  if (error) return fail("DB_ERROR", "Could not load jobs.", 500);

  return ok({ jobs: jobs ?? [] });
});
