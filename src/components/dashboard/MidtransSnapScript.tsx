"use client";

import Script from "next/script";
import { snapScriptUrl } from "@/lib/payment/snap";

// Without a client key nothing loads, and paying falls back to Midtrans' own page.
export function MidtransSnapScript({ nonce }: { nonce?: string }) {
  const clientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY;
  const src = snapScriptUrl(clientKey);
  return src ? <Script src={src} data-client-key={clientKey} strategy="afterInteractive" nonce={nonce} /> : null;
}
