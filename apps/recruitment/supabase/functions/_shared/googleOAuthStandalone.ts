// Standalone Google OAuth (Calendar only) — for staff who can't use the
// normal Connect Google button because it's a Supabase Auth *sign-in* flow
// (supabase.auth.signInWithOAuth), which isn't safe to run against an account
// that already has a password-based identity (see AuthContext's
// PASSWORD_ONLY_EMAILS). Mirrors microsoftGraph.ts's authorize/callback
// shape exactly — the only provider-specific pieces are the endpoint URLs
// and the scope. Writes into the SAME google_oauth_tokens table the normal
// flow uses (see store-google-token), so googleCalendar.ts and
// google-connection need no changes at all to pick up a row created here.

const SCOPE = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email";

function redirectUri(): string {
  const base = Deno.env.get("SUPABASE_URL") ?? "";
  return `${base}/functions/v1/oauth-google-callback`;
}

// profileId is carried through the redirect round-trip inside `state` — a
// random nonce is mixed in so the value isn't a guessable, replayable token.
export function encodeState(profileId: string): string {
  const nonce = crypto.randomUUID();
  return btoa(JSON.stringify({ profileId, nonce })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(state: string): { profileId: string } | null {
  try {
    const padded = state.replace(/-/g, "+").replace(/_/g, "/").padEnd(state.length + ((4 - (state.length % 4)) % 4), "=");
    const parsed = JSON.parse(atob(padded));
    return typeof parsed?.profileId === "string" ? { profileId: parsed.profileId } : null;
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(profileId: string): string | null {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID");
  if (!clientId) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    state: encodeState(profileId),
    access_type: "offline",
    prompt: "consent",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

export async function exchangeCodeForTokens(code: string): Promise<TokenResponse> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID") ?? "";
  const clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET") ?? "";
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  return res.json();
}

export const STANDALONE_SCOPE = SCOPE;
