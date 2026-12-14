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

export async function syncSupabaseUserToDb(params: {
  id: string;
  email: string;
  fullName?: string;
  phoneNumber?: string | null;
}): Promise<User> {
  const displayName =
    params.fullName?.trim() || params.email.split("@")[0] || "Member Gym";

  return prisma.user.upsert({
    where: { id: params.id },
    update: {
      email: params.email,
    },
    create: {
      id: params.id,
      email: params.email,
      fullName: displayName,
      phoneNumber: params.phoneNumber ?? null,
      role: Role.MEMBER,
    },
  });
}

export async function getCurrentUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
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
      return dbUser.deletedAt ? null : dbUser;
    }

    // Auto-sync user signed in via Supabase Auth if not yet mirrored in public.users.
    const meta = claims.user_metadata as
      | { full_name?: string; phone_number?: string }
      | undefined;

    return await syncSupabaseUserToDb({
      id: claims.sub,
      email: claims.email,
      fullName: meta?.full_name,
      phoneNumber: meta?.phone_number ?? null,
    });
  } catch (err) {
    // An outage must not look like "logged out" with no trace.
    console.error("[auth] getCurrentUser gagal:", err);
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Silakan login terlebih dahulu.", 401);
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
