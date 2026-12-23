import { afterEach, describe, expect, it, vi } from "vitest";

const { openPayment } = await import("../payment/snap");

const checkout = {
  gateway: "midtrans",
  token: "tok-1",
  redirectUrl: "https://app.sandbox.midtrans.com/snap/v4/redirection/tok-1",
};

function stubWindow(snap?: object) {
  const assign = vi.fn();
  vi.stubGlobal("window", { snap, location: { assign } });
  return assign;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("openPayment when Snap has not loaded", () => {
  it("falls back to Midtrans' own page when the script is blocked, so the member can still pay", () => {
    vi.stubEnv("NEXT_PUBLIC_MIDTRANS_CLIENT_KEY", "SB-Mid-client-test");
    const assign = stubWindow(undefined);
    const onOutcome = vi.fn();

    openPayment(checkout, onOutcome);

    expect(assign).toHaveBeenCalledWith(checkout.redirectUrl);
    expect(onOutcome).not.toHaveBeenCalled();
  });

  it("uses Midtrans' own page when no client key is configured at all", () => {
    vi.stubEnv("NEXT_PUBLIC_MIDTRANS_CLIENT_KEY", "");
    const assign = stubWindow(undefined);

    openPayment(checkout, vi.fn());

    expect(assign).toHaveBeenCalledWith(checkout.redirectUrl);
  });

  it("opens the Snap popup when Snap is loaded", () => {
    vi.stubEnv("NEXT_PUBLIC_MIDTRANS_CLIENT_KEY", "SB-Mid-client-test");
    const pay = vi.fn();
    const assign = stubWindow({ pay });

    openPayment(checkout, vi.fn());

    expect(pay).toHaveBeenCalledWith("tok-1", expect.any(Object));
    expect(assign).not.toHaveBeenCalled();
  });
});
