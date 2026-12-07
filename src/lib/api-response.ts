import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";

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
  if (err instanceof Error) {
    // PostgreSQL exclusion constraint violation (23P01) -> slot conflict
    if (
      err.message.includes("trainer_bookings_no_overlap_excl") ||
      err.message.includes("23P01")
    ) {
      return NextResponse.json(
        {
          error:
            "Slot waktu tersebut baru saja dipesan orang lain. Silakan pilih jam lain.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json(
    { error: "Terjadi kesalahan internal server." },
    { status: 500 }
  );
}
