import { env } from "cloudflare:test";
import { createDb } from "../../src/db/client";

export function testDb() {
  return createDb(env.DB);
}
