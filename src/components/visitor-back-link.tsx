import "server-only";
import { Suspense } from "react";
import { BackLink, BackPlaceholder } from "@/components/back-navigation";
import { visitorBackTarget } from "@/lib/auth/visitor";

async function ResolvedBackLink() {
  return <BackLink target={await visitorBackTarget()}/>;
}
/** Session-aware back link for public pages; the static shell holds only a placeholder. */
export function VisitorBackLink() {
  return <Suspense fallback={<BackPlaceholder/>}><ResolvedBackLink/></Suspense>;
}
