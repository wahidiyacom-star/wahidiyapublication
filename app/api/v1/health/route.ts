import { jsonOk, optionsResponse } from "@/lib/api-v1";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  let dbOk = false;
  try {
    await one(`select 1 as ok`);
    dbOk = Boolean(process.env.DATABASE_URL?.trim());
  } catch {
    dbOk = false;
  }
  return jsonOk(req, {
    ok: true,
    service: "boighor-api-v1",
    database: dbOk ? "connected" : "unconfigured",
    time: new Date().toISOString(),
  });
}
