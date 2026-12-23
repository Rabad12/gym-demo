import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canEmbedSnap,
  payWithSnap,
  snapOutcomeMessage,
  snapScriptUrl,
  snapTokenForCheckout,
  snapTokenFromRedirect,
  type SnapOutcome,
} from "../payment/snap";

const REDIRECT = "https://app.sandbox.midtrans.com/snap/v4/redirection/tok-123";

describe("snap helpers", () => {
  it("picks the script that matches the client key, or none without a key", () => {
    expect(snapScriptUrl("SB-Mid-client-abc")).toBe("https://app.sandbox.midtrans.com/snap/snap.js");
    expect(snapScriptUrl("Mid-client-abc")).toBe("https://app.midtrans.com/snap/snap.js");
    expect(snapScriptUrl("")).toBeNull();
    expect(snapScriptUrl(undefined)).toBeNull();
  });

  it("reads the token from a stored payment page, or gives up", () => {
    expect(snapTokenFromRedirect(REDIRECT)).toBe("tok-123");
    expect(snapTokenFromRedirect("https://example.com/lain")).toBeNull();
    expect(snapTokenFromRedirect("bukan url")).toBeNull();
  });

  it("never opens Snap for the mock gateway, and falls back to the stored page when paying again", () => {
    expect(snapTokenForCheckout({ gateway: "mock", token: "mock-snap-x", redirectUrl: null })).toBeNull();
    expect(snapTokenForCheckout({ gateway: "midtrans", token: "tok-1", redirectUrl: REDIRECT })).toBe("tok-1");
    expect(snapTokenForCheckout({ gateway: "midtrans", token: null, redirectUrl: REDIRECT })).toBe("tok-123");
    expect(snapTokenForCheckout(undefined)).toBeNull();
  });

  it("tells the member the payment can be continued after closing the popup", () => {
    expect(snapOutcomeMessage("close")).toBe("Pembayaran belum selesai. Bisa dilanjutkan dari kartu ini.");
  });
});

describe("payWithSnap", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns false when the Snap script has not loaded", () => {
    vi.stubGlobal("window", {});
    expect(payWithSnap("tok-1", vi.fn())).toBe(false);
  });

  it("opens the popup and reports each ending once, without calling the server", () => {
    const pay = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal("window", { snap: { pay } });
    vi.stubGlobal("fetch", fetchMock);
    const outcomes: SnapOutcome[] = [];

    expect(payWithSnap("tok-1", (o) => outcomes.push(o))).toBe(true);
    const [token, options] = pay.mock.calls[0];
    options.onSuccess();
    options.onPending();
    options.onError();
    options.onClose();

    expect(token).toBe("tok-1");
    expect(outcomes).toEqual(["success", "pending", "error", "close"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("closes a payment that is still open first, because Snap throws on a second one", () => {
    const calls: string[] = [];
    vi.stubGlobal("window", {
      snap: { hide: () => calls.push("hide"), pay: () => calls.push("pay"), embed: () => calls.push("embed") },
    });

    payWithSnap("tok-1", vi.fn());
    payWithSnap("tok-2", vi.fn(), "snap-box");

    expect(calls).toEqual(["hide", "pay", "hide", "embed"]);
  });

  it("embeds inside the given container when snap.embed is available", () => {
    const pay = vi.fn();
    const embed = vi.fn();
    vi.stubGlobal("window", { snap: { pay, embed } });
    const outcomes: SnapOutcome[] = [];

    expect(canEmbedSnap()).toBe(true);
    expect(payWithSnap("tok-2", (o) => outcomes.push(o), "snap-box")).toBe(true);
    expect(pay).not.toHaveBeenCalled();
    expect(embed).toHaveBeenCalledOnce();
    const [token, options] = embed.mock.calls[0];
    expect(token).toBe("tok-2");
    expect(options.embedId).toBe("snap-box");
    options.onSuccess();
    expect(outcomes).toEqual(["success"]);
  });
});
