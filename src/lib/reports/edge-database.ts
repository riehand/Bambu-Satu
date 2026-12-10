import postgres from "postgres";
import type { WorkerDatabase } from "./worker-core";

const ref = "bofoowyzlnfhwcstlmgp";
export function edgeWorkerDatabase(url: string, ca: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "postgresql:" || parsed.hostname !== "aws-0-ap-south-1.pooler.supabase.com"
    || !["5432", "6543"].includes(parsed.port) || parsed.pathname !== "/postgres"
    || decodeURIComponent(parsed.username) !== `wb_pdf_worker.${ref}` || !parsed.password
    || parsed.search || !ca.includes("BEGIN CERTIFICATE")) throw Error("RESTRICTED_DATABASE_REQUIRED");
  // Explicit options: never consume Edge's privileged SUPABASE_DB_URL/PG* defaults.
  const sql = postgres({ host: parsed.hostname, port: Number(parsed.port), database: "postgres",
    username: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password),
    ssl: { rejectUnauthorized: true, ca }, prepare: false, max: 1, connect_timeout: 10,
    idle_timeout: 5, max_lifetime: 60, onnotice: () => {},
    connection: { application_name: "wellbeing-edge-pdf", statement_timeout: 10000, lock_timeout: 3000 },
  });
  const check = async (tx: postgres.TransactionSql) => {
    const [role] = await tx`SELECT session_user='wb_pdf_worker' AND current_user='wb_pdf_worker'
      AND NOT(rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
      AND NOT EXISTS(SELECT 1 FROM pg_class WHERE relowner=r.oid)
      AND NOT EXISTS(SELECT 1 FROM pg_roles t WHERE t.oid<>r.oid AND (pg_has_role(r.oid,t.oid,'SET') OR pg_has_role(r.oid,t.oid,'USAGE'))) AS safe
      FROM pg_roles r WHERE rolname=session_user`;
    if (!role?.safe) throw Error("UNSAFE_WORKER_ROLE");
  };
  const db: WorkerDatabase = {
    async $queryRaw<T>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T> {
      if (values.some(v => typeof v !== "string" && typeof v !== "number")) throw Error("SQL_PARAMETER");
      const query = strings.reduce((text, fragment, i) => text + (i ? `$${i}` : "") + fragment, "");
      // Query text comes only from tagged source literals, values stay separate parameters.
      const result = await sql.begin(async tx => {
        await check(tx);
        return await tx.unsafe(query, values as (string | number)[]);
      });
      return result as T;
    },
  };
  return { db, verify: () => sql.begin("read only", check), close: () => sql.end({ timeout: 2 }) };
}
