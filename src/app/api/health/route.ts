import { NextResponse } from "next/server";
import { getMidtransConfig } from "@/lib/payment/midtrans";

export async function GET() {
  let payment: { gateway: string; mode: string; configured: boolean };

  try {
    const config = getMidtransConfig();
    payment = {
      gateway: "midtrans",
      mode: config.mode,
      configured: config.serverKey !== null,
    };
  } catch (err) {
    payment = {
      gateway: "midtrans",
      mode: "invalid-config",
      configured: false,
    };
    console.error("[health] konfigurasi Midtrans tidak valid:", err);
  }

  return NextResponse.json({
    ok: true,
    service: "apex-gym-api",
    payment,
    timestamp: new Date().toISOString(),
  });
}
