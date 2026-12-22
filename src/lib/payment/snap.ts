// Midtrans Snap popup. Nothing here decides whether an order is paid: that always comes from the server.
export type SnapOutcome = "success" | "pending" | "error" | "close";

interface SnapOptions {
  onSuccess: () => void;
  onPending: () => void;
  onError: () => void;
  onClose: () => void;
}

declare global {
  interface Window {
    snap?: {
      pay: (token: string, options: SnapOptions) => void;
      embed?: (token: string, options: SnapOptions & { embedId: string }) => void;
      hide?: () => void;
    };
  }
}

export function snapScriptUrl(clientKey: string | undefined): string | null {
  if (!clientKey) return null;
  return clientKey.startsWith("SB-")
    ? "https://app.sandbox.midtrans.com/snap/snap.js"
    : "https://app.midtrans.com/snap/snap.js";
}

// Stored payment pages look like https://app.sandbox.midtrans.com/snap/v4/redirection/{token}
export function snapTokenFromRedirect(redirectUrl: string): string | null {
  if (!URL.canParse(redirectUrl)) return null;
  return /\/redirection\/([^/]+)/.exec(new URL(redirectUrl).pathname)?.[1] ?? null;
}

export interface CheckoutInfo {
  gateway?: string;
  token?: string | null;
  redirectUrl?: string | null;
}

export function snapTokenForCheckout(checkout: CheckoutInfo | undefined): string | null {
  if (checkout?.gateway !== "midtrans") return null;
  return checkout.token ?? snapTokenFromRedirect(checkout.redirectUrl ?? "");
}

const MESSAGES: Record<SnapOutcome, string> = {
  success: "Pembayaran diterima, sedang dicek.",
  pending: "Pembayaran diterima, sedang dicek.",
  close: "Pembayaran belum selesai. Bisa dilanjutkan dari kartu ini.",
  error: "Pembayaran gagal dibuka. Coba lagi.",
};

export function snapOutcomeMessage(outcome: SnapOutcome): string {
  return MESSAGES[outcome];
}

/** True when Midtrans Snap can render directly inside a page container. */
export function canEmbedSnap(): boolean {
  return typeof window !== "undefined" && typeof window.snap?.embed === "function";
}

/** False when Snap has not loaded; the caller then uses the payment page instead. */
export function payWithSnap(
  token: string,
  onOutcome: (outcome: SnapOutcome) => void,
  embedId?: string
): boolean {
  if (!window.snap) return false;
  const options: SnapOptions = {
    onSuccess: () => onOutcome("success"),
    onPending: () => onOutcome("pending"),
    onError: () => onOutcome("error"),
    onClose: () => onOutcome("close"),
  };
  if (embedId && typeof window.snap.embed === "function") {
    window.snap.embed(token, { ...options, embedId });
    return true;
  }
  window.snap.pay(token, options);
  return true;
}

/** Popup when possible, otherwise Midtrans' own page. The mock gateway has neither. */
export function openPayment(checkout: CheckoutInfo | undefined, onOutcome: (outcome: SnapOutcome) => void): void {
  const token = snapTokenForCheckout(checkout);
  if (token && payWithSnap(token, onOutcome)) return;
  // A client key is configured but Snap is not loaded (e.g. the dev server started before the key was added).
  // Leaving the page here would send the member to Midtrans and back to the top of the dashboard.
  if (token && process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY) {
    onOutcome("error");
    return;
  }
  if (checkout?.redirectUrl) window.location.assign(checkout.redirectUrl); // same tab: popups after an await are blocked on mobile
}
