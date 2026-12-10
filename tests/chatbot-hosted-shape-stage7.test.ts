import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mapChatbotConsentPersistenceRowV1, type ChatbotConsentPersistenceRow } from "@/lib/integrations/chatbot/consent-persistence-mapper";

// Every row is synthetic. No Supabase connection, actual profile or assessment data.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const a = id(1), b = id(2), s = id(3), otherSession = id(4), r = id(5), otherReport = id(6);
const start = "2026-11-01T00:00:00Z", end = "2026-11-08T00:00:00Z", revoke = "2026-11-02T00:00:00Z";
let db: PGlite;
const draft = readFileSync("tests/fixtures/chatbot-hosted-shape-draft.sql", "utf8");
async function grant(n: number, participant = a, session = s, report = r) {
  return db.query(`INSERT INTO wb_chatbot.sharing_grants(id,participant_id,assessment_session_id,report_id,recipient,purpose,scope,policy_version,granted_at,expires_at)
    VALUES($1,$2,$3,$4,'WELLBEING_CHATBOT_BACKEND','PERSONAL_WELLBEING_SUPPORT','ASSESSMENT_RESULT_V1','chatbot-assessment-sharing-v1',$5,$6)`, [id(n),participant,session,report,start,end]);
}
async function audit(n: number) {
  return (await db.query<{action: string}>("SELECT action FROM wb_chatbot.audit_events WHERE consent_id=$1 ORDER BY occurred_at", [id(n)])).rows.map(row=>row.action);
}
beforeAll(async()=>{
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE website_runtime; CREATE ROLE chatbot_app;
    CREATE TABLE public.users(id uuid PRIMARY KEY);
    CREATE TABLE public.assessment_sessions(id uuid PRIMARY KEY, participant_id uuid NOT NULL REFERENCES public.users(id), UNIQUE(id,participant_id));
    CREATE TABLE public.reports(id uuid PRIMARY KEY, assessment_session_id uuid NOT NULL UNIQUE REFERENCES public.assessment_sessions(id), UNIQUE(id,assessment_session_id));
    CREATE TEMP TABLE wb_chatbot_local_fixture(id boolean);`);
  await db.query("INSERT INTO public.users VALUES ($1),($2)",[a,b]);
  await db.query("INSERT INTO public.assessment_sessions VALUES ($1,$2),($3,$4)",[s,a,otherSession,b]);
  await db.query("INSERT INTO public.reports VALUES ($1,$2),($3,$4)",[r,s,otherReport,otherSession]);
  await db.exec(draft);
});
afterAll(async()=>{await db?.close();});
describe.sequential("Stage 7 — production-shaped consent storage, local only",()=>{
  it("keeps all application roles outside private schema and tables",async()=>{
    for(const role of ["anon","authenticated","service_role","website_runtime","chatbot_app"]){
      const {rows}=await db.query<{usage:boolean;read:boolean;insertable:boolean;updateable:boolean}>(`SELECT has_schema_privilege($1,'wb_chatbot','USAGE') AS usage, has_table_privilege($1,'wb_chatbot.sharing_grants','SELECT') AS read, has_table_privilege($1,'wb_chatbot.audit_events','INSERT') AS insertable, has_table_privilege($1,'wb_chatbot.sharing_grants','UPDATE') AS updateable`,[role]);
      expect(rows[0]).toEqual({usage:false,read:false,insertable:false,updateable:false});
    }
  });
  it("rejects participant/session mismatch",async()=>{await expect(grant(10,b,s,r)).rejects.toThrow();});
  it("rejects report/session mismatch",async()=>{await expect(grant(11,a,s,otherReport)).rejects.toThrow();});
  it("persists compatible grant and appends grant audit atomically",async()=>{
    await grant(12);
    const {rows}=await db.query("SELECT * FROM wb_chatbot.sharing_grants WHERE id=$1",[id(12)]);
    const mapped=mapChatbotConsentPersistenceRowV1(rows[0] as ChatbotConsentPersistenceRow);
    expect(mapped.participantId).toBe(a); expect(mapped.reportId).toBe(r); expect(await audit(12)).toEqual(["GRANTED"]);
  });
  it("rejects duplicate open grant and edits to immutable scope",async()=>{
    await expect(grant(13)).rejects.toThrow();
    await expect(db.query("UPDATE wb_chatbot.sharing_grants SET expires_at=$1 WHERE id=$2",["2026-11-09T00:00:00Z",id(12)])).rejects.toThrow();
  });
  it("records revoke once and permits a new grant after closure",async()=>{
    await db.query("UPDATE wb_chatbot.sharing_grants SET revoked_at=$1 WHERE id=$2",[revoke,id(12)]);
    expect(await audit(12)).toEqual(["GRANTED","REVOKED"]);
    await expect(db.query("UPDATE wb_chatbot.sharing_grants SET revoked_at=$1 WHERE id=$2",[revoke,id(12)])).rejects.toThrow();
    await grant(14);
  });
  it("marks expiration and appends expiration audit",async()=>{
    await expect(db.query("UPDATE wb_chatbot.sharing_grants SET expired_at=$1 WHERE id=$2",[revoke,id(14)])).rejects.toThrow();
    await db.query("UPDATE wb_chatbot.sharing_grants SET expired_at=$1 WHERE id=$2",[end,id(14)]);
    expect(await audit(14)).toEqual(["GRANTED","EXPIRED"]);
  });
  it("rejects ordinary audit edits and deletion of grant history",async()=>{
    await expect(db.query("DELETE FROM wb_chatbot.audit_events WHERE consent_id=$1",[id(12)])).rejects.toThrow();
    await expect(db.query("DELETE FROM wb_chatbot.sharing_grants WHERE id=$1",[id(12)])).rejects.toThrow();
  });
});
