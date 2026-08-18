import type { AuthRequest } from "@cloudflare/workers-oauth-provider";

type StatePayload = {
  authRequest: AuthRequest;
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

export async function signState(
  secret: string,
  authRequest: AuthRequest,
): Promise<string> {
  const payload: StatePayload = {
    authRequest,
    nonce: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
  };
  const json = JSON.stringify(payload);
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(json));
  return `${stringToBase64Url(json)}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

export async function verifyState(
  secret: string,
  state: string,
  maxAgeSeconds = 600,
): Promise<AuthRequest> {
  const [encodedPayload, encodedSig] = state.split(".");
  if (!encodedPayload || !encodedSig) {
    throw new Error("malformed state parameter");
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
    throw new Error("invalid state signature");
  }

  const payload = JSON.parse(json) as StatePayload;
  if (Math.floor(Date.now() / 1000) - payload.iat > maxAgeSeconds) {
    throw new Error("state parameter expired");
  }

  return payload.authRequest;
}
