// GET /functions/v1/oauth-google-callback
// Google redirects the browser here after consent. No Authorization header
// arrives on this hop (it's a plain browser redirect, not a fetch from the
// app) — the signed-in person is instead recovered from `state`, which
// oauth-google-authorize minted for exactly this profile id.
//
// Writes into the SAME google_oauth_tokens table the normal sign-in-based
// Connect Google flow uses (see store-google-token) — googleCalendar.ts and
// google-connection are keyed by profile_id/google_email and a scope string
// containing "calendar", with no idea which flow populated the row.

import { corsHeaders, preflight } from "../_shared/http.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { decodeState, exchangeCodeForTokens, STANDALONE_SCOPE } from "../_shared/googleOAuthStandalone.ts";

function redirectTo(path: string): Response {
  const base = Deno.env.get("PUBLIC_SITE_URL") ?? "http://localhost:5173";
  return new Response(null, { status: 302, headers: { ...corsHeaders, Location: `${base}${path}` } });
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError || !code || !state) {
    return redirectTo(`/ta/settings?google_error=${encodeURIComponent(oauthError || "missing_code")}`);
  }

  const decoded = decodeState(state);
  if (!decoded) return redirectTo("/ta/settings?google_error=invalid_state");

  const tokenData = await exchangeCodeForTokens(code);
  if (!tokenData.access_token) {
    console.error("Google token exchange failed:", tokenData);
    return redirectTo(`/ta/settings?google_error=${encodeURIComponent(tokenData.error || "token_exchange_failed")}`);
  }
  if (!tokenData.refresh_token) {
    // Google only grants one on fresh consent — always requested via
    // prompt=consent, so this should never happen, but without it nothing
    // can be refreshed later, so treat it the same as a failed exchange.
    return redirectTo("/ta/settings?google_error=no_refresh_token");
  }

  let email: string | null = null;
  try {
    const me = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const meJson = await me.json();
    email = meJson.email || null;
  } catch { /* non-fatal — handled by the !email check below */ }

  if (!email) return redirectTo("/ta/settings?google_error=no_email");

  const svc = serviceClient();
  const { error } = await svc.from("google_oauth_tokens").upsert(
    {
      profile_id: decoded.profileId,
      google_email: email,
      refresh_token: tokenData.refresh_token,
      scope: STANDALONE_SCOPE,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "profile_id" },
  );
  if (error) {
    console.error("Could not store Google token:", error.message);
    return redirectTo("/ta/settings?google_error=storage_failed");
  }

  return redirectTo("/ta/settings?google_connected=1");
});
