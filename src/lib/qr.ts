import { SignJWT, jwtVerify } from "jose";
import { QR_TOKEN_TTL_SECONDS, getQrJwtSecret } from "./env";

const QR_PURPOSE = "gym-checkin";

export interface QrTokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

export interface ReplayStore {
  consume(jti: string, expiresAtMs: number): Promise<boolean> | boolean;
}

// In-memory replay cache scoped per server instance to prevent immediate screenshot reuse.
const memoryReplayMap = new Map<string, number>();

export const defaultReplayStore: ReplayStore = {
  consume(jti: string, expiresAtMs: number): boolean {
    const now = Date.now();
    for (const [key, exp] of memoryReplayMap.entries()) {
      if (exp <= now) {
        memoryReplayMap.delete(key);
      }
    }
    if (memoryReplayMap.has(jti)) {
      return false;
    }
    memoryReplayMap.set(jti, expiresAtMs);
    return true;
  },
};

export async function signAttendanceQrToken(options: {
  userId: string;
  secret?: Uint8Array;
  ttlSeconds?: number;
  nowSeconds?: number;
}): Promise<{ token: string; expiresAt: Date; ttlSeconds: number }> {
  const ttlSeconds = options.ttlSeconds ?? QR_TOKEN_TTL_SECONDS;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const expSeconds = nowSeconds + ttlSeconds;
  const secret = options.secret ?? getQrJwtSecret();
  const jti = crypto.randomUUID();

  const token = await new SignJWT({ purpose: QR_PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(options.userId)
    .setJti(jti)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expSeconds)
    .sign(secret);

  return {
    token,
    expiresAt: new Date(expSeconds * 1000),
    ttlSeconds,
  };
}

export type VerifyQrResult =
  | { ok: true; payload: QrTokenPayload }
  | {
      ok: false;
      reason: "INVALID_QR" | "QR_EXPIRED" | "QR_REPLAYED";
      message: string;
    };

export async function verifyAttendanceQrToken(
  token: string,
  options?: {
    secret?: Uint8Array;
    replayStore?: ReplayStore;
    now?: Date;
  }
): Promise<VerifyQrResult> {
  const secret = options?.secret ?? getQrJwtSecret();
  const replayStore = options?.replayStore ?? defaultReplayStore;

  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
      currentDate: options?.now,
    });

    if (
      payload.purpose !== QR_PURPOSE ||
      typeof payload.sub !== "string" ||
      typeof payload.jti !== "string" ||
      typeof payload.exp !== "number" ||
      typeof payload.iat !== "number"
    ) {
      return {
        ok: false,
        reason: "INVALID_QR",
        message: "Format token QR tidak valid.",
      };
    }

    const accepted = await replayStore.consume(payload.jti, payload.exp * 1000);
    if (!accepted) {
      return {
        ok: false,
        reason: "QR_REPLAYED",
        message: "Token QR sudah pernah digunakan. Minta member me-refresh QR.",
      };
    }

    return {
      ok: true,
      payload: {
        sub: payload.sub,
        jti: payload.jti,
        iat: payload.iat,
        exp: payload.exp,
      },
    };
  } catch (err) {
    if (err instanceof Error && err.name === "JWTExpired") {
      return {
        ok: false,
        reason: "QR_EXPIRED",
        message: "Kode QR sudah kedaluwarsa (> 60 detik).",
      };
    }
    return {
      ok: false,
      reason: "INVALID_QR",
      message: "Kode QR tidak valid atau tanda tangan tidak cocok.",
    };
  }
}
