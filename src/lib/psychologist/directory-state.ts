/*
 * Participant psychologist directory state carried in the URL (Phase 9 Sprint 3).
 * Only non-sensitive, supported parameters survive: page, focus and language.
 * Everything else (including any return URL) is dropped, and every link built
 * here is an internal path, so the detail page cannot be turned into an open
 * redirect. Sorting is fixed server-side (name, id) and is not a parameter.
 */
export type DirectoryState = { page: number; focus?: string; language?: string };
type RawParams = Record<string, string | string[] | undefined> | URLSearchParams;

export const DIRECTORY_PATH = "/participant/psychologists";
const MAX_PAGE = 10_000;
const MAX_TEXT = 50;

function first(params: RawParams, key: string) {
  const value = params instanceof URLSearchParams ? params.get(key) ?? undefined : params[key];
  return Array.isArray(value) ? value[0] : value;
}
function text(value: string | undefined) {
  // Strip control characters, collapse whitespace, then apply the API's 50-char limit.
  const cleaned = value?.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT).trim();
  return cleaned || undefined;
}
export function parseDirectoryState(params: RawParams): DirectoryState {
  const rawPage = first(params, "page");
  const page = rawPage && /^[1-9]\d{0,4}$/.test(rawPage) ? Math.min(Number(rawPage), MAX_PAGE) : 1;
  return { page, focus: text(first(params, "focus")), language: text(first(params, "language")) };
}
/** "" for the default state, otherwise "?..." with only supported keys. */
export function directorySearch(state: DirectoryState) {
  const query = new URLSearchParams();
  if (state.focus) query.set("focus", state.focus);
  if (state.language) query.set("language", state.language);
  if (state.page > 1) query.set("page", String(state.page));
  const value = query.toString();
  return value ? `?${value}` : "";
}
export function directoryHref(state: DirectoryState) { return `${DIRECTORY_PATH}${directorySearch(state)}`; }
export function psychologistDetailHref(id: string, state: DirectoryState) {
  return `${DIRECTORY_PATH}/${encodeURIComponent(id)}${directorySearch(state)}`;
}
export function hasDirectoryFilters(state: DirectoryState) { return !!(state.focus || state.language); }
