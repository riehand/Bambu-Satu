export function usePathname() {
  if (window.location.pathname.startsWith("/participant/")) return window.location.pathname;
  const view=new URLSearchParams(window.location.search).get("view") ?? "dashboard";
  return view === "questionnaire" ? "/participant/assessment/test" : view === "introduction" ? "/participant/assessment" : view === "results" ? "/participant/assessment/test/results" : `/participant/${view}`;
}
export function useRouter() { return {
  push: (path:string)=>{window.history.pushState({},"",path);},
  replace: (path:string)=>{window.dispatchEvent(new CustomEvent("test-router",{detail:{action:"replace",path}}));window.history.replaceState({},"",path);},
  refresh: ()=>{window.dispatchEvent(new CustomEvent("test-router",{detail:{action:"refresh"}}));},
}; }
export function useSearchParams() { return new URLSearchParams(window.location.search); }
