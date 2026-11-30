import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  try {
    await query(`delete from sessions where token_hash = $1`, [auth.tokenHash]);
    return jsonOk(req, { ok: true });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
