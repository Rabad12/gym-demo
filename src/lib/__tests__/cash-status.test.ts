import { describe, expect, it } from "vitest";
import { isCashRequestOpen } from "../payment/cash-status";

const now = new Date("2026-12-17T10:00:00Z");
const cash = { paymentMethod: "CASH", status: "UNPAID" as const, expiresAt: new Date(now.getTime() + 60_000) };

describe("isCashRequestOpen", () => {
  it("is open before its deadline", () => expect(isCashRequestOpen(cash, now)).toBe(true));
  it("closes at the deadline", () => expect(isCashRequestOpen({ ...cash, expiresAt: now }, now)).toBe(false));
  it("ignores online payments", () => expect(isCashRequestOpen({ ...cash, paymentMethod: null }, now)).toBe(false));
  it("ignores a paid request", () => expect(isCashRequestOpen({ ...cash, status: "PAID" }, now)).toBe(false));
});
