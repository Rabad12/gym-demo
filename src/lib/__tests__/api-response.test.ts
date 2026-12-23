import { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ AuthError: class AuthError extends Error {} }));

const { handleApiError } = await import("../api-response");

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("internal prisma text", { code, clientVersion: "6.19.0" });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("handleApiError", () => {
  it("answers a body that is not valid JSON with 400, and logs it in case it came from a gateway", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = handleApiError(new SyntaxError("Unexpected end of JSON input"));

    expect(res.status).toBe(400);
    expect(log).toHaveBeenCalledOnce();
  });

  it("answers an id that is not a UUID with 404, since no row can match it", async () => {
    const res = handleApiError(prismaError("P2023"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Data tidak ditemukan." });
  });

  it("keeps every other error a generic 500 that leaks nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = handleApiError(new Error("db exploded: SELECT * FROM users"));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Terjadi kesalahan internal server." });
  });
});
