import { HelpView } from "@/components/public/info-pages";
import { VisitorBackLink } from "@/components/visitor-back-link";
import "../participant/participant.css";
export default function HelpPage() { return <HelpView back={<VisitorBackLink/>}/>; }
