// GET /functions/v1/careers-jobs
// Public: the company website's careers page lists open roles through this,
// authenticated with CAREERS_API_KEY (see _shared/careersAuth.ts) instead of
// a Supabase session. Published jobs are already public under RLS
// (jobs_select_published), but this gives the website one stable, curated
// shape instead of a raw PostgREST query it would have to keep in sync with
// the schema — and keeps internal columns (created_by, draft/closed rows) out
// of what an external site can see.

import { fail, ok, preflight } from "../_shared/http.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { verifyCareersRequest } from "../_shared/careersAuth.ts";

const COLUMNS =
  "id, job_code, title, department, location, work_mode, employment_type, " +
  "experience, description, responsibilities, required_skills, preferred_skills, " +
  "qualifications, benefits, deadline, created_at";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "GET") return fail("METHOD", "GET only.", 405);
  if (!verifyCareersRequest(req)) return fail("FORBIDDEN", "Invalid API key.", 403);

  const svc = serviceClient();
  // Same same-day cutoff submit-application uses, so a job doesn't disappear
  // from the listing hours before the nightly close_expired_jobs cron would
  // have closed it, nor stay listed past its own deadline.
  const today = new Date().toISOString().slice(0, 10);
  const { data: jobs, error } = await svc
    .from("jobs")
    .select(COLUMNS)
    .eq("status", "published")
    // This feed is Ccentrik Infotech's careers site only — Ccentrik Global
    // openings (and any not-yet-classified job, company = null) never appear
    // here, even if published.
    .eq("company", "Ccentrik Infotech")
    .or(`deadline.is.null,deadline.gte.${today}`)
    .order("created_at", { ascending: false });
  if (error) return fail("DB_ERROR", "Could not load jobs.", 500);

  return ok({ jobs: jobs ?? [] });
});
