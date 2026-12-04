// Development builds can use a hosted backend. Only the explicit isolated
// fixture may enable the provisional institutional workflow in development.
export function isolatedConsultationPolicy() {
  if (["hosted", "staging"].includes(process.env.WELLBEING_RUNTIME ?? "")) return false;
  return process.env.NODE_ENV === "test" || (process.env.NODE_ENV === "development" && Boolean(process.env.WELLBEING_LOCAL_RUNTIME_FILE));
}

// Explicit deployment opt-in only after the manual Phase 5 SQL and policy review.
// No NODE_ENV shortcut may activate a hosted consultation.
export function consultationPolicyEnabled() {
  return isolatedConsultationPolicy() ||
    (["hosted", "staging"].includes(process.env.WELLBEING_RUNTIME ?? "") &&
      process.env.WELLBEING_CONSULTATION_POLICY === "phase5-v1");
}
