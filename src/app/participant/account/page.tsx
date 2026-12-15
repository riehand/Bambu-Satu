import { BackLink } from "@/components/back-navigation";
import { AccountSettings } from "@/components/account/password-change-form";

// The participant layout already verifies the session and PARTICIPANT role.
export default function ParticipantAccountPage() {
  return <AccountSettings back={<BackLink target="participant"/>}/>;
}
