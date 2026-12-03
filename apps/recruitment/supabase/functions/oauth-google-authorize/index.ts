// POST /functions/v1/oauth-google-authorize
// Returns the Google consent URL for the signed-in TA to connect a Google
// Calendar grant without touching their Supabase Auth session — see
// _shared/googleOAuthStandalone.ts for why this exists (password-only
// accounts can't use the normal sign-in-based Connect Google button).
// The caller redirects the whole page to it — see oauth-google-callback
// for the return trip.

import { fail, ok, preflight } from "../_shared/http.ts";
import { currentProfile } from "../_shared/supabase.ts";
import { buildAuthorizeUrl } from "../_shared/googleOAuthStandalone.ts";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail("METHOD", "POST only.", 405);

  const profile = await currentProfile(req);
  if (!profile) return fail("FORBIDDEN", "Sign in required.", 403);

  const url = buildAuthorizeUrl(profile.id);
  if (!url) {
    return fail("NOT_CONFIGURED", "Google sign-in isn't configured yet. Add GOOGLE_OAUTH_CLIENT_ID to the project's secrets.", 500);
  }
  return ok({ url });
});
