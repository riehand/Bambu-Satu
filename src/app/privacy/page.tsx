import { PrivacyView } from "@/components/public/info-pages";
import { VisitorBackLink } from "@/components/visitor-back-link";
import "../participant/participant.css";
export default function PrivacyPage() { return <PrivacyView back={<VisitorBackLink/>}/>; }
