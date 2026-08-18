export type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

// Authenticated requests key on the user id so one invitee can't starve another;
// requests without a resolved user (e.g. a pre-auth probe on /mcp) fall back to IP.
export function rateLimitKey(request: Request, userId?: number): string {
  if (userId != null) return `user:${userId}`;
  return `ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`;
}

/** Returns a 429 Response if the key is over budget, otherwise null. */
export async function enforceRateLimit(
  limiter: RateLimiter,
  key: string,
): Promise<Response | null> {
  const { success } = await limiter.limit({ key });
  if (success) return null;
  return new Response("Too Many Requests", { status: 429 });
}
