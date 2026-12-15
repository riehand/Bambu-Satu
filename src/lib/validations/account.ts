import { z } from "zod";

/** Supabase Auth hashes with bcrypt, which reads at most 72 bytes of a password. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_BYTES = 72;
export type PasswordRule = "length" | "maxBytes" | "lower" | "upper" | "number" | "symbol";
export const PASSWORD_RULES: readonly PasswordRule[] = ["length", "lower", "upper", "number", "symbol", "maxBytes"];

/** Rules the password does not satisfy yet (shared by the form checklist and the server). */
export function passwordIssues(password: string): PasswordRule[] {
  const checks: Record<PasswordRule, boolean> = {
    length: [...password].length >= PASSWORD_MIN_LENGTH,
    maxBytes: new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES,
    lower: /\p{Ll}/u.test(password),
    upper: /\p{Lu}/u.test(password),
    number: /\p{Nd}/u.test(password),
    symbol: /[^\p{L}\p{Nd}\s]/u.test(password),
  };
  return PASSWORD_RULES.filter(rule => !checks[rule]);
}

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().max(128),
  confirmPassword: z.string().max(128),
}).strict().superRefine((value, ctx) => {
  if (passwordIssues(value.newPassword).length) ctx.addIssue({ code: "custom", path: ["newPassword"], message: "WEAK_PASSWORD" });
  else if (value.newPassword === value.currentPassword) ctx.addIssue({ code: "custom", path: ["newPassword"], message: "SAME_PASSWORD" });
  if (value.newPassword !== value.confirmPassword) ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "PASSWORD_MISMATCH" });
});
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
