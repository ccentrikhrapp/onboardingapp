// API-key auth for the public Careers integration — lets an external site
// (the company website's careers/jobs page) list published jobs and submit
// applications without ever holding a Supabase session. One shared secret
// (CAREERS_API_KEY), same shape as INTEGRATION_SHARED_SECRET for the
// HR<->Recruitment link — see serviceAuth.ts.

export function verifyCareersRequest(req: Request): boolean {
  const expected = Deno.env.get("CAREERS_API_KEY");
  if (!expected) return false;
  const got = req.headers.get("X-Careers-Api-Key");
  return got === expected;
}
