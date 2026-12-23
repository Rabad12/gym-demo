import { Role, type User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403 = 401
  ) {
    super(message);
  }
}

/** mfaPending: an admin who has not entered an authenticator code in this session. */
export type CurrentUser = User & { mfaPending: boolean };

export async function syncSupabaseUserToDb(params: {
  id: string;
  email: string;
  fullName?: string;
  phoneNumber?: string | null;
}): Promise<User> {
  // Sign-up metadata is written by the user, also outside our register route, so it is limited here.
  const displayName =
    String(params.fullName ?? "").trim().slice(0, 100) || params.email.split("@")[0] || "Member Gym";

  return prisma.user.upsert({
    where: { id: params.id },
    update: {
      email: params.email,
    },
    create: {
      id: params.id,
      email: params.email,
      fullName: displayName,
      phoneNumber: String(params.phoneNumber ?? "").trim().slice(0, 30) || null,
      role: Role.MEMBER,
    },
  });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  // Database errors are not "logged out": they surface as errors, so a short outage
  // does not end everyone's session (the pages send null users to /auth/signout).
  const supabase = await createSupabaseServerClient();
  // getClaims verifies the JWT locally (ES256 keys), saving a round trip to Supabase Auth per request.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub || !claims.email) {
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: claims.sub },
  });

  if (dbUser) {
    if (dbUser.deletedAt) return null;
    return { ...dbUser, mfaPending: dbUser.role === Role.ADMIN && claims.aal !== "aal2" };
  }

  // Auto-sync user signed in via Supabase Auth if not yet mirrored in public.users.
  const meta = claims.user_metadata as
    | { full_name?: string; phone_number?: string }
    | undefined;

  const user = await syncSupabaseUserToDb({
    id: claims.sub,
    email: claims.email,
    fullName: meta?.full_name,
    phoneNumber: meta?.phone_number ?? null,
  });
  return { ...user, mfaPending: false };
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Silakan login terlebih dahulu.", 401);
  }
  if (user.mfaPending) {
    throw new AuthError("Masukkan kode authenticator dulu di halaman /mfa.", 403);
  }
  return user;
}

export async function requireRole(allowedRoles: Role[]): Promise<User> {
  const user = await requireUser();
  if (!allowedRoles.includes(user.role)) {
    throw new AuthError("Anda tidak memiliki izin untuk mengakses fitur ini.", 403);
  }
  return user;
}
