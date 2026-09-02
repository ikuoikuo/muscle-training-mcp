import type { AuthRequest } from "@cloudflare/workers-oauth-provider";

type StatePayload = {
  authRequest: AuthRequest;
  // Bound to a login_state cookie set on the initiating browser (src/oauth/authorize-app.ts),
  // so a callback replayed with an attacker's own valid code+state can't be used to log a
  // victim's browser into the attacker's account (login CSRF).
  browserNonce: string;
  nonce: string;
  iat: number;
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function stringToBase64Url(s: string): string {
  return bytesToBase64Url(new TextEncoder().encode(s));
}

function base64UrlToString(b64url: string): string {
  return new TextDecoder().decode(base64UrlToBytes(b64url));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

// Shared HMAC sign/verify used by both the Google-login `state` param and the
// approval-ticket param below — same secret and wire format, different payload shape.
async function signPayload(secret: string, payload: unknown): Promise<string> {
  const json = JSON.stringify(payload);
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(json));
  return `${stringToBase64Url(json)}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

async function verifyPayload<T extends { iat: number }>(
  secret: string,
  token: string,
  maxAgeSeconds: number,
): Promise<T> {
  const [encodedPayload, encodedSig] = token.split(".");
  if (!encodedPayload || !encodedSig) {
    throw new Error("malformed token");
  }

  const json = base64UrlToString(encodedPayload);
  const key = await hmacKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    base64UrlToBytes(encodedSig),
    new TextEncoder().encode(json),
  );
  if (!valid) {
    throw new Error("invalid signature");
  }

  const payload = JSON.parse(json) as T;
  if (Math.floor(Date.now() / 1000) - payload.iat > maxAgeSeconds) {
    throw new Error("token expired");
  }

  return payload;
}

export async function signState(
  secret: string,
  authRequest: AuthRequest,
  browserNonce: string,
): Promise<string> {
  const payload: StatePayload = {
    authRequest,
    browserNonce,
    nonce: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
  };
  return signPayload(secret, payload);
}

export async function verifyState(
  secret: string,
  state: string,
  maxAgeSeconds = 600,
): Promise<{ authRequest: AuthRequest; browserNonce: string }> {
  const payload = await verifyPayload<StatePayload>(secret, state, maxAgeSeconds);
  return { authRequest: payload.authRequest, browserNonce: payload.browserNonce };
}

export type ApprovalTicketPayload = {
  authRequest: AuthRequest;
  userId: string;
  email: string;
  scope: string[];
  iat: number;
};

// Separate from signState/verifyState: different payload shape (no browserNonce,
// carries the granted scope + userId decided at /callback), same secret/HMAC scheme.
export async function signApprovalTicket(
  secret: string,
  data: Omit<ApprovalTicketPayload, "iat">,
): Promise<string> {
  const payload: ApprovalTicketPayload = { ...data, iat: Math.floor(Date.now() / 1000) };
  return signPayload(secret, payload);
}

export async function verifyApprovalTicket(
  secret: string,
  ticket: string,
  maxAgeSeconds = 600,
): Promise<ApprovalTicketPayload> {
  return verifyPayload<ApprovalTicketPayload>(secret, ticket, maxAgeSeconds);
}
