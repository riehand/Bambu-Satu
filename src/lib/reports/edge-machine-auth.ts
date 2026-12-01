import { Buffer } from "node:buffer";
export type MachineConfig = { url: string; publishableKey: string; subject: string; email: string; password: string };
export class MachineAuthError extends Error {
  constructor(readonly retryAfter = 30) { super("MACHINE_AUTH_UNAVAILABLE"); }
}
export async function withMachineToken<T>(config: MachineConfig, operation: (token: string) => Promise<T>, request: typeof fetch = fetch) {
  if (config.url !== "https://bofoowyzlnfhwcstlmgp.supabase.co"
    || !config.publishableKey.startsWith("sb_publishable_") || !config.password
    || !/^[a-f0-9-]{36}$/.test(config.subject)) throw new MachineAuthError();
  const headers = { apikey: config.publishableKey, "Content-Type": "application/json" };
  let token = "";
  try {
    const response = await request(`${config.url}/auth/v1/token?grant_type=password`, {
      method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ email: config.email, password: config.password }),
    });
    if (!response.ok) {
      const delay = Number(response.headers.get("retry-after"));
      throw new MachineAuthError(Number.isFinite(delay) && delay > 0 ? Math.min(3600, Math.ceil(delay)) : 30);
    }
    const session = await response.json();
    token = typeof session.access_token === "string" ? session.access_token : "";
    // Discard refresh token. Each invocation owns its own short-lived Auth session.
    delete session.refresh_token; delete session.access_token;
    if (token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new MachineAuthError();
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    const now = Math.floor(Date.now() / 1000);
    if (session.user?.id !== config.subject || claims.sub !== config.subject
      || claims.role !== "wb_report_storage" || claims.iss !== `${config.url}/auth/v1`
      || claims.aud !== "authenticated" || !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp)
      || claims.iat > now || claims.exp <= now + 30 || claims.exp - claims.iat > 900
      || (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now))) throw new MachineAuthError();
    // Token is obtained directly from pinned HTTPS Auth, not caller-supplied claims.
    // Storage verifies its signature and live machine-enabled RLS on each request.
    return await operation(token);
  } finally {
    if (token) {
      const response = await request(`${config.url}/auth/v1/logout?scope=local`, {
        method: "POST", headers: { ...headers, Authorization: `Bearer ${token}` },
        redirect: "error", signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      token = "";
      // No retry of the job: caller reconciles persisted report state before a retry.
      if (!response?.ok) throw new MachineAuthError();
    }
  }
}
