import "server-only";
import { cache } from "react";
import { authFailureCode } from "./verification";
import { reportFailure } from "@/lib/diagnostics";
import type { User } from "@prisma/client";
import { gatewayMode, hasDatabaseRequest, withVerifiedDatabaseRequest, verifiedDatabaseSubject, DalError } from "@/lib/dal/context";
import { redirect, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { dashboardPaths, isAppRole, type AppRole } from "./roles";

export class AuthError extends Error {
  constructor(public readonly reason: "unauthenticated" | "inactive" | "profile" | "forbidden") {
    super(reason);
  }
}

// Identity comes from verified Auth; role/active status come from the database.
export async function getCurrentProfile() {
  try { return await withApplicationDatabase(readCurrentProfile); }
  catch (error) {
    // Nested API boundaries may map errors before the outer DAL boundary sees them.
    if (error instanceof DalError && error.code === "AUTH_REQUIRED") throw new AuthError("unauthenticated");
    if (error instanceof DalError && error.code === "ACTIVE_PROFILE_REQUIRED") throw new AuthError("inactive");
    if (error instanceof DalError && error.code === "FORBIDDEN") throw new AuthError("forbidden");
    throw error;
  }
}

async function readCurrentProfile() {
  const supabase = await createClient();
  // Hosted DAL already verified getUser at the request boundary. Never trust getSession alone.
  let verifiedId: string;
  if (gatewayMode()) {
    verifiedId = verifiedDatabaseSubject();
  } else {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw new DalError(authFailureCode(error));
    if (!data.user || !data.user.email_confirmed_at) throw new AuthError("unauthenticated");
    verifiedId = data.user.id;
  }
  const profile = gatewayMode() ? await prisma.user.findUnique({
    where: { id: verifiedId },
    select: {
      id: true, fullName: true, email: true, phoneNumber: true,
      institutionalId: true, userType: true, role: true, isActive: true,
    },
  }) : await readSessionProfile(supabase, verifiedId);
  if (!profile || !isAppRole(profile.role)) throw new AuthError("profile");
  if (!profile.isActive) throw new AuthError("inactive");
  return profile;
}

type Profile = Pick<User, "id" | "fullName" | "email" | "phoneNumber" | "institutionalId" | "userType" | "role" | "isActive">;
async function readSessionProfile(supabase: Awaited<ReturnType<typeof createClient>>, verifiedId: string): Promise<Profile | null> {
  // Publishable key + user's cookie session; never a service-role or owner client.
  // Supabase aliases preserve the canonical profile DTO used by all three roles.
  const { data, error } = await supabase.from("users")
    .select("id,fullName:full_name,email,phoneNumber:phone_number,institutionalId:institutional_id,userType:user_type,role,isActive:is_active")
    .eq("id", verifiedId).maybeSingle();
  if (error) throw new DalError("PROFILE_UNAVAILABLE");
  if (data && data.id !== verifiedId) throw new AuthError("forbidden");
  return data;
}

// Use inside every protected backend operation, not only page layouts.
export async function requireApiRole(role: AppRole) {
  const profile = await getCurrentProfile();
  if (profile.role !== role) throw new AuthError("forbidden");
  return profile;
}

const getPageProfile = cache(getCurrentProfile);

export async function requirePageRole(role: AppRole) {
  // Auth and the DAL freshness clock belong to a real request, not prerender.
  await connection();
  let profile;
  try {
    profile = await getPageProfile();
  } catch (error) {
    // Preserve Next.js request-time rendering signals with Cache Components.
    unstable_rethrow(error);
    if (error instanceof AuthError) redirect(`/auth/login?reason=${error.reason}`);
    reportFailure("PAGE_PROFILE", error);
    throw new Error("PROFILE_TEMPORARILY_UNAVAILABLE");
  }
  if (profile.role !== role) redirect(dashboardPaths[profile.role]);
  return profile;
}

// Request boundary for locally installed least-privilege DAL; never an env-enabled signer.
export async function withApplicationDatabase<T>(work:()=>Promise<T>) {
  if (!gatewayMode() || hasDatabaseRequest()) return work();
  const client=await createClient();
  try { return await withVerifiedDatabaseRequest(client.auth,work); }
  catch(error) {
    if(error instanceof DalError && error.code==="AUTH_REQUIRED") throw new AuthError("unauthenticated");
    if(error instanceof DalError && error.code==="FORBIDDEN") throw new AuthError("forbidden");
    if(error instanceof DalError && error.code==="ACTIVE_PROFILE_REQUIRED") throw new AuthError("inactive");
    throw error;
  }
}
