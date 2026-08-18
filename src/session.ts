export const SESSION_COOKIE_NAME = "session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export type SessionPayload = { userId: number; email: string };

type SignedPayload = SessionPayload & { iat: number };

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

export async function createSessionToken(
  secret: string,
  payload: SessionPayload,
): Promise<string> {
  const signed: SignedPayload = { ...payload, iat: Math.floor(Date.now() / 1000) };
  const json = JSON.stringify(signed);
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(json));
  return `${stringToBase64Url(json)}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  secret: string,
  token: string,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS,
): Promise<SessionPayload> {
  const [encodedPayload, encodedSig] = token.split(".");
  if (!encodedPayload || !encodedSig) {
    throw new Error("malformed session token");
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
    throw new Error("invalid session signature");
  }

  const payload = JSON.parse(json) as SignedPayload;
  if (Math.floor(Date.now() / 1000) - payload.iat > maxAgeSeconds) {
    throw new Error("session expired");
  }

  return { userId: payload.userId, email: payload.email };
}
