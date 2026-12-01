import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Thiếu biến môi trường DATABASE_URL (Neon Postgres). Hãy cấu hình trong .env.local hoặc Vercel Settings."
    );
  }
  return url;
}

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!cachedDb) {
    const sql = neon(getDatabaseUrl());
    cachedDb = drizzle(sql, { schema });
  }
  return cachedDb;
}

