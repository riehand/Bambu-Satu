"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage, ChatPage } from "@/lib/consultations/chat-service";
import { CHAT_BODY_LIMIT, CHAT_POLL_MS } from "@/lib/consultations/chat-policy";
import type { ChatCommand } from "@/lib/validations/chat";
import "./chat-panel.css";
import { useI18n } from "@/components/preferences/preference-provider";
import { LocalizedError, apiErrorText, useLocalizedText } from "@/components/preferences/localized-text";
import { formatDate } from "@/lib/i18n/format";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/preferences";

const time = (value: string, locale: Locale) => formatDate(value, locale, { dateStyle: "short", timeStyle: "medium" });
function failure(body: Parameters<typeof apiErrorText>[0], status: number, fallback: (t: Dictionary) => string) {
  return new LocalizedError(apiErrorText(body, status, fallback, t => t.services.codes), status);
}
function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const unique = new Map(current.map(item => [item.id, item]));
  for (const item of incoming) unique.set(item.id, item);
  return [...unique.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
export function ConsultationChat({ appointmentId, active }: { appointmentId: string; active: boolean }) {
  const { t } = useI18n();
  if (!active) return <p role="status">{t.services.chat.inactive}</p>;
  return <ChatPanel key={appointmentId} appointmentId={appointmentId}/>;
}
function ChatPanel({ appointmentId }: { appointmentId: string }) {
  // The draft lives in component state only; changing the language re-renders
  // this panel without remounting it, so an unsent draft is kept.
  const { t, locale } = useI18n();
  const c = t.services.chat;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<ChatCommand | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  // Messages are resolved at render time, so they follow a language switch.
  const [error, setError] = useLocalizedText();
  const [sendError, setSendError] = useLocalizedText();
  const [confirmed, setConfirmed] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const [closed, setClosed] = useState(false);
  const list = useRef<HTMLOListElement | null>(null);
  const follow = useRef(true);
  const prepend = useRef<{height:number;top:number} | null>(null);
  const [newMessages, setNewMessages] = useState(false);
  const [older, setOlder] = useState<string | null>(null);
  const mounted = useRef(false), readBusy = useRef(false), writeBusy = useRef(false), blocked = useRef(false);
  const latest = useRef<string | null>(null), pendingRef = useRef<ChatCommand | null>(null);
  const reader = useRef<AbortController | null>(null), writer = useRef<AbortController | null>(null);
  const epoch = useRef(0), expiry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const url = `/api/consultations/${appointmentId}/messages`;

  const lockPanel = useCallback(() => {
    blocked.current = true; reader.current?.abort(); writer.current?.abort();
    setClosed(true); setLoading(false); setSending(false);
    setMessages([]); setCanSend(false); setDraft(""); setPending(null); pendingRef.current = null;
    setOlder(null); latest.current = null;
    setConfirmed(false); setSendError(""); setError(t => t.services.chat.closed);
  }, [setError, setSendError]);
  const refresh = useCallback((before?: string) => {
    if (readBusy.current || writeBusy.current || blocked.current) return Promise.resolve();
    readBusy.current = true;
    const version = ++epoch.current, controller = new AbortController(); reader.current = controller;
    const query = new URLSearchParams();
    if (before) query.set("before", before); else if (latest.current) query.set("after", latest.current);
    return fetch(`${url}?${query}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok || !result.success) throw failure(result, response.status, t => t.services.chat.loadFailed);
      if (!mounted.current || controller.signal.aborted || version !== epoch.current) return;
      const page = result.data as ChatPage;
      if (before && list.current) prepend.current = {height:list.current.scrollHeight,top:list.current.scrollTop};
      else if (page.items.length && !follow.current) setNewMessages(true);
      setMessages(current => mergeMessages(current, page.items));
      if (before || !latest.current) setOlder(page.nextCursor);
      if (!before) latest.current = page.latestCursor;
      setCanSend(page.canSend); setError("");
      if (expiry.current) clearTimeout(expiry.current);
      // Relative server time only disables the client early; server remains authoritative.
      const remaining = new Date(page.scheduledEndAt).getTime() - new Date(page.serverNow).getTime();
      expiry.current = setTimeout(lockPanel, Math.max(0, remaining));
      const uncertain = pendingRef.current;
      if (uncertain && page.items.some(item => item.own && item.clientMessageId === uncertain.clientMessageId && item.body === uncertain.body)) {
        pendingRef.current = null; setPending(null); setDraft(""); setSendError(""); setConfirmed(true);
      }
    }).catch((cause: unknown) => {
      if (!mounted.current || controller.signal.aborted || version !== epoch.current) return;
      if ([401, 403, 404, 409].includes(cause instanceof LocalizedError ? cause.status ?? 0 : 0)) lockPanel();
      else { setCanSend(false); } // Retain the cursor and unsent draft on recoverable network failures.
      setError(cause instanceof LocalizedError ? cause.text : t => t.services.chat.loadFailed);
    }).finally(() => {
      if (reader.current === controller) readBusy.current = false;
      if (mounted.current && !controller.signal.aborted && version === epoch.current) setLoading(false);
    });
  }, [url, lockPanel, setError, setSendError]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const poll = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(poll, CHAT_POLL_MS);
    document.addEventListener("visibilitychange", poll);
    const offline = () => { setCanSend(false); setError(t => t.services.chat.offline); };
    window.addEventListener("online", poll);
    window.addEventListener("offline", offline);
    return () => {
      mounted.current = false; clearInterval(timer); if (expiry.current) clearTimeout(expiry.current);
      reader.current?.abort(); writer.current?.abort();
      readBusy.current = false;
      document.removeEventListener("visibilitychange", poll); window.removeEventListener("online", poll); window.removeEventListener("offline", offline);
    };
  }, [refresh, setError]);

  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    if (prepend.current) {
      node.scrollTop = prepend.current.top + node.scrollHeight - prepend.current.height;
      prepend.current = null;
    } else if (follow.current) node.scrollTop = node.scrollHeight;
  }, [messages]);

  async function send() {
    if (!canSend || writeBusy.current || blocked.current) return;
    const command = pendingRef.current ?? { clientMessageId: crypto.randomUUID(), body: draft.trim() };
    if (!command.body || command.body.length > CHAT_BODY_LIMIT) return;
    pendingRef.current = command; setPending(command);
    writeBusy.current = true; ++epoch.current; reader.current?.abort();
    setSending(true); setSendError(""); setConfirmed(false);
    const controller = new AbortController(); writer.current = controller;
    try {
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(command), signal: controller.signal });
      const result = await response.json();
      if (!response.ok || !result.success) throw failure(result, response.status, t => t.services.chat.sendUnconfirmed);
      if (!mounted.current || controller.signal.aborted) return;
      follow.current = true; setNewMessages(false);
      setMessages(current => mergeMessages(current, [result.data.message as ChatMessage]));
      // Do not advance latest cursor from a send response: a peer message may precede it.
      pendingRef.current = null; setPending(null); setDraft(""); setConfirmed(true);
    } catch (cause) {
      if (mounted.current && !controller.signal.aborted) {
        if ([401, 403, 404].includes(cause instanceof LocalizedError ? cause.status ?? 0 : 0)) lockPanel();
        setSendError(cause instanceof LocalizedError ? cause.text : t => t.services.chat.sendRetry);
      }
    } finally {
      writeBusy.current = false;
      if (mounted.current) { setSending(false); void refresh(); }
    }
  }
  return <section className="consultation-chat" aria-label={c.region} aria-busy={loading || sending}>
    <h3>{c.title}</h3>
    <p>{c.privacy}</p>
    {loading && <p role="status">{c.loading}</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="wb-button secondary ph-button" disabled={sending || closed} onClick={() => void refresh()}>{c.reload}</button>
    {older && <button type="button" className="wb-button secondary ph-button" disabled={sending} onClick={() => void refresh(older)}>{c.older}</button>}
    {newMessages && <button type="button" className="wb-button secondary ph-button" onClick={() => { follow.current = true; setNewMessages(false); if (list.current) list.current.scrollTop = list.current.scrollHeight; }}>{c.newest}</button>}
    <ol ref={list} className="consultation-messages" aria-label={c.list} tabIndex={0} onScroll={() => {
      const node = list.current;
      if (node) { follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64; if (follow.current) setNewMessages(false); }
    }}>
      {(error ? [] : messages).map(message => <li key={message.id} className={message.own ? "chat-own" : "chat-peer"}>
        <strong>{message.own ? c.you : message.senderRole === "PSYCHOLOGIST" ? c.psychologist : c.participant}</strong>
        <p>{message.body}</p><time dateTime={message.createdAt}>{time(message.createdAt, locale)} WIB</time>
      </li>)}
    </ol>
    {!loading && !error && !messages.length && <p>{c.empty}</p>}
    <form onSubmit={event => { event.preventDefault(); void send(); }}>
      <label htmlFor={`chat-${appointmentId}`}>{c.label}</label>
      <textarea id={`chat-${appointmentId}`} rows={3} maxLength={CHAT_BODY_LIMIT} value={draft} disabled={!canSend || sending || pending !== null}
        aria-describedby={`chat-limit-${appointmentId}`} onChange={event => { setDraft(event.target.value); setConfirmed(false); }}/>
      <small id={`chat-limit-${appointmentId}`}>{c.limit(draft.length, CHAT_BODY_LIMIT)}</small>
      <button className="wb-button ph-button" type="submit" disabled={!canSend || sending || (!pending && !draft.trim())}>{sending ? c.sending : pending ? c.resend : c.send}</button>
    </form>
    {sending && <p role="status">{c.waiting}</p>}
    {sendError && <p role="alert">{sendError} {c.sameId}</p>}
    {confirmed && <p role="status">{c.confirmed}</p>}
  </section>;
}
