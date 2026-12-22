import { describe, expect, it } from "vitest";
import { issueManualCode, resolveManualCode } from "../qr-code";

const NOW = 1_800_000_000_000;

describe("manual check-in codes", () => {
  it("issues a 10-character code from the readable alphabet", () => {
    const code = issueManualCode("header.payload.sig", 60, NOW);

    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
  });

  it("resolves a live code back to its QR token, ignoring case and spaces", () => {
    const code = issueManualCode("token-a", 60, NOW);

    expect(resolveManualCode(code, NOW + 1000)).toBe("token-a");
    expect(resolveManualCode(` ${code.toLowerCase()} `, NOW + 1000)).toBe("token-a");
  });

  it("stops resolving once the QR token it stands for has expired", () => {
    const code = issueManualCode("token-b", 60, NOW);

    expect(resolveManualCode(code, NOW + 60_000)).toBeNull();
  });

  it("does not resolve a JWT or an unknown code", () => {
    expect(resolveManualCode("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig", NOW)).toBeNull();
    expect(resolveManualCode("ZZZZZZZZZZ", NOW)).toBeNull();
  });

  it("issues a different code each time", () => {
    const codes = new Set(Array.from({ length: 50 }, () => issueManualCode("t", 60, NOW)));

    expect(codes.size).toBe(50);
  });
});
