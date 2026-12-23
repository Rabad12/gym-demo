import { describe, expect, it } from "vitest";
import { manualCode, userIdForManualCode } from "../qr-code";

const NOW = 1_800_000_000_000;
const USERS = ["user-a", "user-b", "user-c"];

describe("manual check-in codes", () => {
  it("is 10 readable characters and differs per member and per minute", () => {
    const code = manualCode("user-a", NOW);

    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
    expect(manualCode("user-b", NOW)).not.toBe(code);
    expect(manualCode("user-a", NOW + 60_000)).not.toBe(code);
  });

  it("is the same on every server, since nothing is stored", () => {
    expect(manualCode("user-a", NOW)).toBe(manualCode("user-a", NOW));
  });

  it("finds the member for at least a minute after the code was shown", () => {
    const lateInWindow = NOW + 59_000;
    const code = manualCode("user-b", lateInWindow);

    expect(userIdForManualCode(code, USERS, lateInWindow + 59_000)).toBe("user-b");
    expect(userIdForManualCode(code, USERS, NOW + 120_000)).toBeNull();
  });

  it("finds nobody for an unknown code", () => {
    expect(userIdForManualCode("ZZZZZZZZZZ", USERS, NOW)).toBeNull();
  });
});
