import { createSessionToken } from "../../src/session";
import { SESSION_SECRET } from "./env";

export async function sessionCookieFor(user: { id: number; email: string }): Promise<string> {
  const token = await createSessionToken(SESSION_SECRET, { userId: user.id, email: user.email });
  return `session=${token}`;
}
