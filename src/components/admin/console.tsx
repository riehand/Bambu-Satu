"use client";
import { BackAction } from "@/components/back-navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AppointmentPage, Overview, PeriodDetail, PeriodPage, PsychologistPage } from "@/lib/admin/service";
import "./console.css";
import type { UserPage, AdminUser, AuditPage } from "@/lib/admin/types";
import { useI18n } from "@/components/preferences/preference-provider";
import { apiErrorMessage } from "@/lib/i18n/api-error";
import { formatCalendarDate, formatDate } from "@/lib/i18n/format";
type Tab = "overview" | "periods" | "psychologists" | "appointments" | "users" | "audit" | "monitor";
const tabs: Tab[] = ["overview", "monitor", "periods", "psychologists", "appointments", "users", "audit"];
/** A failed request is kept as its body and status, so its message follows the current language. */
type Failure = { body: unknown; status: number } | null;

function useAdminText() {
  const { t, locale } = useI18n();
  const a = t.admin;
  return {
    a, t, locale,
    label: (value: string) => a.labels[value] ?? value,
    dateTime: (value: string) => formatDate(value, locale, { dateStyle: "medium", timeStyle: "short" }),
    date: (value: string) => formatCalendarDate(value, locale, { dateStyle: "medium" }),
    failure: (failure: Failure, fallback = a.loadFailed) => failure ? apiErrorMessage(t, locale, failure.body as Parameters<typeof apiErrorMessage>[2], failure.status, fallback, a.codes) : "",
  };
}
function useResource<T>(url: string) {
  const [data, setData] = useState<T | null>(null), [failure, setFailure] = useState<Failure>(null), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
  const current = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController(); current.current = controller;
    void fetch(url, { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok || !result.success) { if (!controller.signal.aborted) setFailure({ body: result, status: response.status }); return; }
      if (!controller.signal.aborted) setData(result.data);
    }).catch(() => { if (!controller.signal.aborted) setFailure({ body: null, status: 0 }); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [url, revision]);
  const error = useAdminText().failure(failure);
  return { data, error, loading, retry: () => { current.current?.abort(); setData(null); setFailure(null); setLoading(true); setRevision(value => value + 1); } };
}
function Feedback({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  const { a } = useAdminText();
  return <>{loading && <p role="status">{a.loading}</p>}{error && <p role="alert">{error}</p>}<button type="button" disabled={loading} onClick={retry}>{a.reload}</button></>;
}
function Pagination({ next, onNext, onFirst }: { next: string | null; onNext: (cursor: string) => void; onFirst: () => void }) {
  const { a } = useAdminText();
  return <div className="admin-pagination"><button type="button" onClick={onFirst}>{a.firstPage}</button><button type="button" disabled={!next} onClick={() => next && onNext(next)}>{a.nextPage}</button></div>;
}
function Status({ value }: { value: string }) { const { label } = useAdminText(); return <span className="admin-status" data-status={value}>{label(value)}</span>; }
function CountTable({ title, rows }: { title: string; rows: { status: string; count: number }[] }) {
  const { a, label } = useAdminText();
  return <table><caption>{title}</caption><thead><tr><th scope="col">{a.status}</th><th scope="col">{a.count}</th></tr></thead><tbody>{rows.map(row => <tr key={row.status}><th scope="row">{label(row.status)}</th><td>{row.count}</td></tr>)}</tbody></table>;
}
function OverviewView({ url }: { url: string }) {
  const { a, date } = useAdminText();
  const o = a.overview;
  const result = useResource<Overview>(url);
  return <section aria-busy={result.loading}><h2>{o.title}</h2><Feedback {...result}/>{result.data && <>
    <p>{o.basis}</p>
    <dl className="admin-kpis">{([[o.kpis.totalParticipants, result.data.totalParticipants ?? a.notAvailable], [o.kpis.students, result.data.students ?? a.notAvailable], [o.kpis.lecturers, result.data.lecturers ?? a.notAvailable], [o.kpis.activeParticipants, result.data.activeParticipants], [o.kpis.activePsychologists, result.data.activePsychologists], [o.kpis.assessmentsStarted, result.data.assessmentsStarted], [o.kpis.assessmentsCompleted, result.data.assessmentsCompleted]] as const).map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>
    <p>{o.activePeriod} <strong>{result.data.activePeriod?.name ?? a.noActivePeriod}</strong>{result.data.activePeriod && ` (${date(result.data.activePeriod.startDate)} – ${date(result.data.activePeriod.endDate)})`}</p>
    <p>{o.quota(String(result.data.activePeriod?.assessmentLimit ?? a.noActivePeriod))}</p><div className="admin-summaries"><CountTable title={o.appointments} rows={result.data.appointments}/><CountTable title={o.consultations} rows={result.data.consultations}/><CountTable title={o.availability} rows={result.data.availability}/></div>
    <p>{o.availabilityNote}</p>
  </>}</section>;
}
function MonitorView({ url }: { url: string }) {
  const { a } = useAdminText();
  const m = a.monitor;
  const result = useResource<{ activeParticipants: number; activePsychologists: number; assessmentsStarted: number; assessmentsCompleted: number; appointments: number }>(url);
  return <section aria-busy={result.loading}><h2>{m.title}</h2><p>{m.lead}</p><Feedback {...result}/>{result.data && <dl className="admin-kpis">{([[m.kpis.activeParticipants, result.data.activeParticipants], [m.kpis.activePsychologists, result.data.activePsychologists], [m.kpis.assessmentsStarted, result.data.assessmentsStarted], [m.kpis.assessmentsCompleted, result.data.assessmentsCompleted], [m.kpis.appointments, result.data.appointments]] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}</section>;
}
function PeriodPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [cursor, setCursor] = useState("");
  return <PickerPage key={cursor} cursor={cursor} value={value} onChange={onChange} onPage={setCursor}/>;
}
function PickerPage({ cursor, value, onChange, onPage }: { cursor: string; value: string; onChange: (value: string) => void; onPage: (value: string) => void }) {
  const p = useAdminText().a.picker;
  const result = useResource<PeriodPage>(`/api/admin/periods?limit=50${cursor ? `&cursor=${cursor}` : ""}`);
  return <div><label>{p.label}<select name="periodId" value={value} onChange={event => onChange(event.target.value)} disabled={result.loading || Boolean(result.error)}><option value="">{p.all}</option>{value && !result.data?.items.some(item => item.id === value) && <option value={value}>{p.selected}</option>}{result.data?.items.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    {result.error && <><p role="alert">{p.failed}</p><button type="button" onClick={result.retry}>{p.retry}</button></>}
    {result.data?.nextCursor && <button type="button" onClick={() => onPage(result.data!.nextCursor!)}>{p.next}</button>}{cursor && <button type="button" onClick={() => onPage("")}>{p.first}</button>}
  </div>;
}
function AdminMutation({ url, label, command, children, onSaved }: { url: string; label: string; command: (data: FormData) => object; children?: React.ReactNode; onSaved: () => void }) {
  const text = useAdminText();
  const m = text.a.mutation;
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState<Failure | "network">(null);
  const sending=useRef(false),controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(sending.current) return;
    const form=new FormData(event.currentTarget);
    if(!window.confirm(m.confirm(label))) return;
    const request=new AbortController();controller.current=request;sending.current=true;setBusy(true);setFailure(null);
    try {
      const response=await fetch(url,{method:"PATCH",headers:{"content-type":"application/json"},signal:request.signal,body:JSON.stringify({...command(form),reason:form.get("reason")})});
      const result=await response.json();
      if(!response.ok || !result.success) { if(!request.signal.aborted) setFailure({ body: result, status: response.ok ? 0 : response.status }); return; }
      if(!request.signal.aborted) onSaved();
    } catch {if(!request.signal.aborted)setFailure("network");}
    finally {sending.current=false;if(!request.signal.aborted)setBusy(false);}
  }
  const error = failure === "network" ? m.failed : text.failure(failure, m.unknown);
  return <form className="admin-create" onSubmit={event=>void submit(event)} aria-busy={busy}><fieldset disabled={busy}><legend>{label}</legend>{children}<label>{m.reason}<textarea name="reason" minLength={5} maxLength={500} required/></label><button>{busy?m.saving:label}</button></fieldset>{error&&<p role="alert">{error}</p>}</form>;
}
function PeriodDetailView({ id, activeId, onSaved }: { id: string; activeId: string|null; onSaved:()=>void }) {
  const { a, date } = useAdminText();
  const d = a.period;
  const result=useResource<PeriodDetail>(`/api/admin/periods/${id}`),p=result.data;
  const saved=()=>{result.retry();onSaved();};
  return <section aria-label={d.region}><h3>{d.detail}</h3><Feedback {...result}/>{p&&<><dl className="admin-detail"><dt>{d.name}</dt><dd>{p.name}</dd><dt>{d.range}</dt><dd>{date(p.startDate)} {d.until} {date(p.endDate)}</dd><dt>{d.limit}</dt><dd>{p.assessmentLimit}</dd><dt>{a.status}</dt><dd>{<Status value={p.status}/>}</dd></dl>
    <p>{d.historical}</p>
    {p.status==="INACTIVE"?<>
      <AdminMutation key={`edit-${p.id}-${p.name}`} url={`/api/admin/periods/${id}`} label={d.save} onSaved={saved} command={f=>({action:"edit-period",name:f.get("name"),startDate:f.get("startDate"),endDate:f.get("endDate"),assessmentLimit:Number(f.get("assessmentLimit"))})}>
        <label>{d.periodName}<input name="name" defaultValue={p.name} required maxLength={120}/></label><label>{d.startDate}<input type="date" name="startDate" defaultValue={p.startDate} required/></label><label>{d.endDate}<input type="date" name="endDate" defaultValue={p.endDate} required/></label><label>{d.limit}<input type="number" name="assessmentLimit" min={0} max={2147483647} defaultValue={p.assessmentLimit} required/></label>
      </AdminMutation>
      <AdminMutation url={`/api/admin/periods/${id}`} label={d.activate} onSaved={saved} command={()=>({action:"activate-period",expectedActiveId:activeId})}><p>{d.activateNote}</p></AdminMutation>
    </>:<>
      <AdminMutation key={`quota-${p.assessmentLimit}`} url={`/api/admin/periods/${id}`} label={d.increase} onSaved={saved} command={f=>({action:"increase-quota",assessmentLimit:Number(f.get("assessmentLimit"))})}><label>{d.newQuota}<input type="number" name="assessmentLimit" min={p.assessmentLimit+1} max={2147483647} required/></label><p>{d.usageKept}</p></AdminMutation>
      <AdminMutation url={`/api/admin/periods/${id}`} label={d.deactivate} onSaved={saved} command={()=>({action:"deactivate-period"})}/>
    </>}
  </>}</section>;
}
function PeriodCreate({ onCreated }: { onCreated: () => void }) {
  const text = useAdminText();
  const d = text.a.period;
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<Failure | "network">(null);
  const controller = useRef<AbortController | null>(null), sending = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (sending.current) return;
    if (!window.confirm(d.createConfirm)) return;
    const data = new FormData(event.currentTarget), request = new AbortController(); controller.current = request;
    sending.current = true; setBusy(true); setFailure(null);
    try {
      const response = await fetch("/api/admin/periods", { method: "POST", headers: { "content-type": "application/json" }, signal: request.signal,
        body: JSON.stringify({ name: data.get("name"), startDate: data.get("startDate"), endDate: data.get("endDate"), assessmentLimit: Number(data.get("assessmentLimit")) }) });
      const result = await response.json();
      if (!response.ok || !result.success) { if (!request.signal.aborted) setFailure({ body: result, status: response.ok ? 0 : response.status }); return; }
      if (!request.signal.aborted) onCreated();
    } catch { if (!request.signal.aborted) setFailure("network"); }
    finally { sending.current = false; if (!request.signal.aborted) setBusy(false); }
  }
  const error = failure === "network" ? d.createFailed : text.failure(failure, d.createUnconfirmed);
  return <form className="admin-create" onSubmit={event => void submit(event)} aria-busy={busy}><h3>{d.createTitle}</h3><p>{d.createLead}</p><fieldset disabled={busy}><legend>{d.createLegend}</legend>
    <label>{d.periodName}<input name="name" required maxLength={120}/></label><label>{d.startDate}<input name="startDate" type="date" required/></label><label>{d.endDate}<input name="endDate" type="date" required/></label><label>{d.limit}<input name="assessmentLimit" type="number" min={0} max={2147483647} step={1} required defaultValue={3}/></label>
    <button type="submit">{busy ? text.a.mutation.saving : d.createSave}</button></fieldset>{busy && <p role="status">{d.waiting}</p>}{error && <p role="alert">{error}</p>}</form>;
}
function PeriodsView({ url, onNext, onFirst }: { url: string; onNext: (value: string) => void; onFirst: () => void }) {
  const { a, date } = useAdminText();
  const p = a.periods;
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const result = useResource<PeriodPage>(url), [selected, setSelected] = useState(""), [saved, setSaved] = useState(false);
  return <section aria-busy={result.loading}><h2>{p.title}</h2><p>{p.lead}</p><Feedback {...result}/>{saved && <p role="status">{p.saved}</p>}{result.data && <>
    <p>{a.overview.activePeriod} <strong>{result.data.activePeriod?.name ?? a.noActivePeriod}</strong></p>
    {!result.data.items.length ? <p>{p.empty}</p> : <div className="admin-table" tabIndex={0} role="region" aria-label={a.tableRegion}><table><caption>{p.caption}</caption><thead><tr><th scope="col">{a.period.name}</th><th scope="col">{p.date}</th><th scope="col">{a.period.limit}</th><th scope="col">{a.status}</th><th scope="col">{p.detail}</th></tr></thead><tbody>{result.data.items.map(item => <tr key={item.id}><th scope="row">{item.name}</th><td>{date(item.startDate)} – {date(item.endDate)}</td><td>{item.assessmentLimit}</td><td>{<Status value={item.status}/>}</td><td><button type="button" onClick={event => { detailTrigger.current = event.currentTarget; setSelected(item.id); }}>{p.view(item.name)}</button></td></tr>)}</tbody></table></div>}
    <Pagination next={result.data.nextCursor} onNext={onNext} onFirst={onFirst}/>{selected && <><BackAction onClick={() => { setSelected(""); detailTrigger.current?.focus(); }}>{p.back}</BackAction><PeriodDetailView key={selected} id={selected} activeId={result.data.activePeriod?.id??null} onSaved={()=>{setSaved(false);result.retry();}}/></>}
    {result.data.canCreate ? <PeriodCreate onCreated={() => { setSaved(true); result.retry(); }}/> : <p>{p.createUnavailable}</p>}
  </>}</section>;
}
function PsychologistsView({ url, onNext, onFirst }: { url: string; onNext: (value: string) => void; onFirst: () => void }) {
  const { a } = useAdminText();
  const p = a.psychologists, c = p.columns;
  const result = useResource<PsychologistPage>(url);
  return <section aria-busy={result.loading}><h2>{p.title}</h2><p>{p.lead}</p><Feedback {...result}/>{result.data && <>
    {!result.data.items.length ? <p>{p.empty}</p> : <div className="admin-table" tabIndex={0} role="region" aria-label={a.tableRegion}><table><caption>{p.caption}</caption><thead><tr><th scope="col">{c.name}</th><th scope="col">{c.profile}</th><th scope="col">{c.account}</th><th scope="col">{c.available}</th><th scope="col">{c.booked}</th><th scope="col">{c.unavailable}</th><th scope="col">{c.completeness}</th></tr></thead><tbody>{result.data.items.map(item => <tr key={item.id}><th scope="row">{item.name}</th><td>{item.profile ? <>{item.profile.professionalTitle || p.noTitle}<br/>{item.profile.qualification}<br/>{item.profile.areasOfFocus.join(", ")}<br/>{item.profile.languages.join(", ")}<br/>{item.profile.consultationMethod}</> : p.noProfile}</td><td>{item.active ? p.active : p.inactive}</td>{["AVAILABLE", "BOOKED", "UNAVAILABLE"].map(status => <td key={status}>{item.availability.find(row => row.status === status)?.count ?? 0}</td>)}<td>{item.profileComplete === undefined ? p.notAssessed : item.profileComplete ? p.complete : p.incomplete}<br/>{p.activity(String(item.appointmentCount ?? a.notAvailable), String(item.consultationCount ?? a.notAvailable))}</td></tr>)}</tbody></table></div>}
    <Pagination next={result.data.nextCursor} onNext={onNext} onFirst={onFirst}/>
  </>}</section>;
}
function AppointmentsView({ url, onNext, onFirst }: { url: string; onNext: (value: string) => void; onFirst: () => void }) {
  const { a, label, dateTime } = useAdminText();
  const p = a.appointments, c = p.columns;
  const result = useResource<AppointmentPage>(url);
  return <section aria-busy={result.loading}><h2>{p.title}</h2><p>{p.lead}</p><Feedback {...result}/>{result.data && <>
    {!result.data.items.length ? <p>{p.empty}</p> : <div className="admin-table" tabIndex={0} role="region" aria-label={a.tableRegion}><table><caption>{p.caption}</caption><thead><tr><th scope="col">{c.schedule}</th><th scope="col">{c.psychologist}</th><th scope="col">{c.status}</th><th scope="col">{c.session}</th></tr></thead><tbody>{result.data.items.map((item, index) => <tr key={`${item.scheduledStartAt}-${index}`}><td>{dateTime(item.scheduledStartAt)} – {dateTime(item.scheduledEndAt)}</td><td>{item.psychologistName}</td><td>{<Status value={item.status}/>}{item.storedStatus && item.storedStatus !== item.status && <small>{p.stored(label(item.storedStatus))}</small>}</td><td>{item.consultationStatus ? label(item.consultationStatus) : p.notRecorded}</td></tr>)}</tbody></table></div>}
    <Pagination next={result.data.nextCursor} onNext={onNext} onFirst={onFirst}/>
  </>}</section>;
}
function UserDetail({ id, onSaved }: { id: string; onSaved:()=>void }) {
  const { a, dateTime } = useAdminText();
  const u = a.users;
  const result = useResource<AdminUser>(`/api/admin/users/${id}`);
  return <section aria-label={u.region}><h3>{u.detail}</h3><Feedback {...result}/>{result.data && <><dl className="admin-detail"><dt>{u.name}</dt><dd>{result.data.name}</dd><dt>{u.role}</dt><dd>{result.data.role}</dd><dt>{u.type}</dt><dd>{result.data.userType ? u.types[result.data.userType] ?? result.data.userType : u.notRecorded}</dd><dt>{a.status}</dt><dd>{result.data.active ? u.active : u.inactive}</dd><dt>{u.registered}</dt><dd>{dateTime(result.data.createdAt)}</dd></dl>{result.data.role!=="SUPERADMIN"&&<AdminMutation url={`/api/admin/users/${id}`} label={result.data.active?u.deactivate:u.activate} command={()=>({active:!result.data!.active,expectedActive:result.data!.active})} onSaved={()=>{result.retry();onSaved();}}><p>{u.statusNote}</p></AdminMutation>}</>}</section>;
}
function UsersView({ url, onNext, onFirst }: { url: string; onNext: (value: string) => void; onFirst: () => void }) {
  const { a } = useAdminText();
  const u = a.users;
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const result = useResource<UserPage>(url), [selected, setSelected] = useState("");
  return <section><h2>{u.title}</h2><p>{u.lead}</p><Feedback {...result}/>{result.data && <>
    {!result.data.items.length ? <p>{u.empty}</p> : <div className="admin-table" tabIndex={0} role="region" aria-label={a.tableRegion}><table><caption>{u.caption}</caption><thead><tr><th>{u.name}</th><th>{u.role}</th><th>{u.type}</th><th>{a.status}</th><th>{a.periods.detail}</th></tr></thead><tbody>{result.data.items.map(row => <tr key={row.id}><th scope="row">{row.name}</th><td>{row.role}</td><td>{row.userType ? u.types[row.userType] ?? row.userType : u.notRecorded}</td><td>{<Status value={row.active ? "ACTIVE" : "INACTIVE"}/>}</td><td><button onClick={event => { detailTrigger.current = event.currentTarget; setSelected(row.id); }}>{u.view(row.name)}</button></td></tr>)}</tbody></table></div>}
    <Pagination next={result.data.nextCursor} onNext={onNext} onFirst={onFirst}/>{selected && <><BackAction onClick={() => { setSelected(""); detailTrigger.current?.focus(); }}>{u.back}</BackAction><UserDetail key={selected} id={selected} onSaved={result.retry}/></>}
  </>}</section>;
}
function AuditView({ url, onNext, onFirst }: { url: string; onNext: (value: string) => void; onFirst: () => void }) {
  const { a, dateTime } = useAdminText();
  const p = a.audit, c = p.columns;
  const result = useResource<AuditPage>(url);
  // Audit values, action codes and IDs are stored records: shown verbatim, never translated.
  return <section><h2>{p.title}</h2><p>{p.lead}</p><Feedback {...result}/>{result.data && <>
    {!result.data.items.length ? <p>{p.empty}</p> : <div className="admin-table" tabIndex={0} role="region" aria-label={a.tableRegion}><table><caption>{p.caption}</caption><thead><tr><th>{c.time}</th><th>{c.action}</th><th>{c.actor}</th><th>{c.target}</th><th>{c.change}</th><th>{c.outcome}</th></tr></thead><tbody>{result.data.items.map(e => <tr key={e.id}><td>{dateTime(e.createdAt)}</td><td>{e.action}</td><td>{e.actorUserId}</td><td>{e.targetType} / {e.targetId}</td><td>{JSON.stringify(e.previousValue)} {p.to} {JSON.stringify(e.newValue)}<br/>{e.reason??"—"}</td><td>{e.outcome}</td></tr>)}</tbody></table></div>}
    <Pagination next={result.data.nextCursor} onNext={onNext} onFirst={onFirst}/>
  </>}</section>;
}
export function AdminConsole({ today, from }: { today: string; from: string }) {
  const { a, label } = useAdminText();
  const f = a.filters;
  const [tab, setTab] = useState<Tab>("overview"), [period, setPeriod] = useState(""), [cursor, setCursor] = useState("");
  const [filters, setFilters] = useState({ from, to: today, periodId: "", active: "all", status: "", search: "", role: "", userType: "", actorUserId: "", action: "" });
  function changeTab(value: Tab) { setTab(value); setCursor(""); setFilters(current => ({ ...current, status: "" })); }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    setFilters({ from: String(data.get("from") ?? filters.from), to: String(data.get("to") ?? filters.to), periodId: period, active: String(data.get("active") ?? "all"), status: String(data.get("status") ?? ""), search: String(data.get("search") ?? ""), role: String(data.get("role") ?? ""), userType: String(data.get("userType") ?? ""), actorUserId: String(data.get("actorUserId") ?? ""), action: String(data.get("action") ?? "") }); setCursor("");
  }
  const params = new URLSearchParams();
  if (tab !== "periods" && tab !== "users") { params.set("from", filters.from); params.set("to", filters.to); }
  if ((tab === "overview" || tab === "appointments") && filters.periodId) params.set("periodId", filters.periodId);
  if (tab === "psychologists") params.set("active", filters.active);
  if (tab === "appointments" && filters.status) params.set("status", filters.status);
  if (tab !== "overview" && tab !== "monitor") params.set("limit", "10");
  if (cursor && tab !== "overview" && tab !== "monitor") params.set("cursor", cursor);
  if (tab === "users") for (const key of ["search", "role", "status", "userType"] as const) { if (filters[key]) params.set(key, filters[key]); }
  if (tab === "audit") for (const key of ["actorUserId", "action"] as const) { if (filters[key]) params.set(key, filters[key]); }
  const url = `/api/admin/${tab === "audit" ? "audit-logs" : tab}?${params}`, paging = { onNext: setCursor, onFirst: () => setCursor("") };
  return <main id="admin-main" className="admin-console"><h1>{a.title}</h1><p>{a.lead}</p><div className="admin-notice">{a.notice}</div>
    <nav aria-label={a.navLabel}>{tabs.map(key => <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => changeTab(key)}>{a.tabs[key]}</button>)}</nav>
    {!["periods", "users", "audit"].includes(tab) && <form key={tab} className="admin-filters" onSubmit={apply}><label>{f.from}<input name="from" type="date" required defaultValue={filters.from}/></label><label>{f.to}<input name="to" type="date" required defaultValue={filters.to}/></label>
      {(tab === "overview" || tab === "appointments") && <PeriodPicker value={period} onChange={setPeriod}/>}
      {tab === "psychologists" && <div><label htmlFor="admin-account-status">{f.accountStatus}</label><select id="admin-account-status" name="active" defaultValue={filters.active}><option value="all">{f.allAccounts}</option><option value="true">{f.active}</option><option value="false">{f.inactive}</option></select></div>}
      {tab === "appointments" && <div><label htmlFor="admin-appointment-status">{f.appointmentStatus}</label><select id="admin-appointment-status" name="status" defaultValue={filters.status}><option value="">{f.allStatuses}</option>{["PENDING", "CONFIRMED", "REJECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "RESCHEDULED", "NO_SHOW"].map(status => <option key={status} value={status}>{label(status)}</option>)}</select></div>}
      <button type="submit">{f.apply}</button><small>{f.rangeNote}</small></form>}
    {tab === "users" && <form className="admin-filters" onSubmit={apply}><label>{f.search}<input name="search" maxLength={100} defaultValue={filters.search}/></label><label>{f.role}<select name="role" defaultValue={filters.role}><option value="">{f.all}</option>{["PARTICIPANT","PSYCHOLOGIST","SUPERADMIN"].map(r => <option key={r}>{r}</option>)}</select></label><label>{f.accountStatus}<select name="status" defaultValue={filters.status}><option value="">{f.all}</option><option value="ACTIVE">{f.active}</option><option value="INACTIVE">{f.inactive}</option></select></label><label>{f.userType}<select name="userType" defaultValue={filters.userType}><option value="">{f.all}</option><option value="STUDENT">{f.student}</option><option value="LECTURER">{f.lecturer}</option></select></label><button>{f.apply}</button></form>}
    {tab === "audit" && <form className="admin-filters" onSubmit={apply}><label>{f.fromShort}<input name="from" type="date" defaultValue={filters.from} required/></label><label>{f.toShort}<input name="to" type="date" defaultValue={filters.to} required/></label><label>{f.actor}<input name="actorUserId" defaultValue={filters.actorUserId}/></label><label>{f.action}<select name="action"><option value="">{f.all}</option>{["PERIOD_CREATED","PERIOD_EDITED","PERIOD_ACTIVATED","PERIOD_DEACTIVATED","QUOTA_INCREASED","ACCOUNT_STATUS_CHANGED"].map(action=><option key={action}>{action}</option>)}</select></label><button>{f.apply}</button></form>}
    {tab === "monitor" ? <MonitorView key={url} url={url}/> : tab === "users" ? <UsersView key={url} url={url} {...paging}/> : tab === "audit" ? <AuditView key={url} url={url} {...paging}/> : tab === "overview" ? <OverviewView key={url} url={url}/> : tab === "periods" ? <PeriodsView key={url} url={url} {...paging}/> : tab === "psychologists" ? <PsychologistsView key={url} url={url} {...paging}/> : <AppointmentsView key={url} url={url} {...paging}/>}
  </main>;
}
