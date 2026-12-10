import "server-only";
import path from "node:path";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { installHostedRuntime } from "./context";
import { httpsService, stagingDatabase, stagingProject } from "./staging-config";


export async function verifyRestrictedRole(client: PrismaClient, expected: "website_runtime" | "wb_pdf_worker") {
  const [role] = await client.$queryRaw<Array<{ safe: boolean }>>`SELECT session_user=${expected} AND NOT(rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) AND NOT EXISTS(SELECT 1 FROM pg_class WHERE relowner=r.oid AND relnamespace='public'::regnamespace) AND NOT EXISTS(SELECT 1 FROM pg_roles t WHERE t.oid<>r.oid AND pg_has_role(r.oid,t.oid,'SET')) AS safe FROM pg_roles r WHERE rolname=session_user`;
  if (!role?.safe) throw new Error("UNSAFE_RUNTIME");
}

export async function installStagingRuntime() {
  const { ref, audience, url, mode } = stagingProject();
  const signerMode = process.env.WELLBEING_SIGNER_MODE ?? "external";
  if (!["external", "supabase-edge"].includes(signerMode) || (signerMode === "supabase-edge" && mode !== "hosted")) throw new Error("SIGNER_CONFIGURATION_REQUIRED");
  const edge = signerMode === "supabase-edge";
  const endpoint = edge ? new URL(`${url}/functions/v1/wellbeing-signer`) : new URL("sign", httpsService(process.env.WELLBEING_SIGNER_URL));
  const token = process.env.WELLBEING_SIGNER_TOKEN;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (edge ? !publishable?.startsWith("sb_publishable_") : !token || !/^[a-f0-9]{64}$/.test(token)) throw new Error("SIGNER_CONFIGURATION_REQUIRED");
  const databaseUrl = new URL(
  stagingDatabase(
    process.env.DATABASE_URL,
    "website_runtime",
    ref,
  ),
);

if (process.env.VERCEL === "1") {
  const certificatePath = path.join(
    process.cwd(),
    "prisma",
    "certs",
    "prod-ca-2021.crt",
  );

  if (!existsSync(certificatePath)) {
    throw new Error("SUPABASE_CA_CERTIFICATE_MISSING");
  }

  databaseUrl.searchParams.set("sslcert", certificatePath);

  // Vercel serverless: reuse database connections
  // through Supabase transaction pooling.
  if (databaseUrl.hostname.endsWith(".pooler.supabase.com")) {
    databaseUrl.port = "6543";
    databaseUrl.searchParams.set("pgbouncer", "true");
    databaseUrl.searchParams.set("connection_limit", "1");
  }
}

const client = new PrismaClient({
  datasources: {
    db: {
      url: databaseUrl.href,
    },
  },
  log: [],
});
  let stage = "DATABASE_CONNECTION";

  try {
    await client.$connect();

    stage = "DATABASE_ROLE_VERIFICATION";
    await verifyRestrictedRole(client, "website_runtime");
    stage = "RUNTIME_INSTALLATION";
    await installHostedRuntime(client, audience, async (payload, accessToken) => {
      if (!accessToken) throw new Error("AUTH_REQUIRED");
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(5000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${edge ? accessToken : token}`, ...(edge ? { apikey: publishable! } : {}) },
        body: JSON.stringify(edge ? { payload } : { payload, accessToken })
      });
      if (!response.ok) throw new Error("SIGNER_UNAVAILABLE");
      const result = await response.json();
      if (typeof result.mac !== "string" || !/^[a-f0-9]{64}$/.test(result.mac)) throw new Error("SIGNER_UNAVAILABLE");
      return result.mac;
    });
  } catch (error) {
    const details = error as {
      name?: unknown;
      code?: unknown;
      errorCode?: unknown;
      message?: unknown;
    } | null;

    const message =
      typeof details?.message === "string"
        ? details.message
        : "";

    const rawCode = details?.code ?? details?.errorCode;

    let safeCode = "UNKNOWN_RUNTIME_ERROR";

    if (typeof rawCode === "string" && /^P\d{4}$/.test(rawCode)) {
      safeCode = rawCode;
    } else if (message === "UNSAFE_RUNTIME") {
      safeCode = "UNSAFE_RUNTIME";
    } else if (message === "STAGING_RUNTIME_REQUIRED") {
      safeCode = "STAGING_RUNTIME_REQUIRED";
    } else if (/could not locate.*query engine/i.test(message)) {
      safeCode = "PRISMA_ENGINE_NOT_FOUND";
    } else if (/unable to require|cannot load library|shared library/i.test(message)) {
      safeCode = "PRISMA_ENGINE_LOAD_FAILED";
    } else if (/openssl|libssl/i.test(message)) {
      safeCode = "PRISMA_OPENSSL_ERROR";
    } else if (/certificate|TLS connection|SSL error/i.test(message)) {
      safeCode = "TLS_VERIFICATION_FAILED";
    } else if (/authentication failed|password authentication/i.test(message)) {
      safeCode = "DATABASE_AUTHENTICATION_FAILED";
    } else if (/can't reach database|connection refused/i.test(message)) {
      safeCode = "DATABASE_UNREACHABLE";
    } else if (/timeout|timed out/i.test(message)) {
      safeCode = "DATABASE_TIMEOUT";
    } else if (/environment variable not found.*DIRECT_URL/i.test(message)) {
      safeCode = "DIRECT_URL_MISSING";
    } else if (/environment variable not found.*DATABASE_URL/i.test(message)) {
      safeCode = "DATABASE_URL_MISSING";
    } else if (details?.name === "PrismaClientInitializationError") {
      safeCode = "PRISMA_INITIALIZATION_ERROR";
    } else if (details?.name === "PrismaClientUnknownRequestError") {
      safeCode = "PRISMA_UNKNOWN_REQUEST_ERROR";
    }

    console.error("[WellBeing] Hosted bootstrap failed", {
      stage,
      code: safeCode,
    });

    await client.$disconnect().catch(() => undefined);

    throw new Error("STAGING_RUNTIME_UNAVAILABLE");
  }

}