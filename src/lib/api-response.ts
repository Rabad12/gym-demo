import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";
import { ClientError } from "./errors";

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Data yang dikirim tidak valid.",
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }
  if (err instanceof ClientError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
    return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });
  }
  // An id that is not a UUID cannot match any row (Prisma P2023), so it is "not found", not a server error.
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2023") {
    return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });
  }
  // Usually the client's body is not valid JSON. Logged, because a gateway answering with HTML looks the same.
  if (err instanceof SyntaxError) {
    console.error("[api]", err);
    return NextResponse.json({ error: "Data yang dikirim tidak valid." }, { status: 400 });
  }
  // PostgreSQL exclusion constraint violation (23P01) -> slot conflict
  if (err instanceof Error && (err.message.includes("trainer_bookings_no_overlap_excl") || err.message.includes("23P01"))) {
    return NextResponse.json(
      { error: "Slot waktu tersebut baru saja dipesan orang lain. Silakan pilih jam lain." },
      { status: 409 }
    );
  }
  // Everything else: log the real error, send a generic message (no SQL, env names or internals).
  console.error("[api]", err);
  return NextResponse.json({ error: "Terjadi kesalahan internal server." }, { status: 500 });
}
