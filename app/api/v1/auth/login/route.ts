import { API_TOKEN_DAYS, generateApiToken, handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, tokenHash } from "@/lib/api-v1";
import { verifyPassword } from "@/lib/auth";
import { one, query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function POST(req: Request) {
  const body = await parseJson<{ email?: string; password?: string }>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) {
    return jsonErr(req, "ইমেইল ও পাসওয়ার্ড দিন।", "bad_request", 400);
  }

  try {
    const u = await one<{ id: number; name: string; email: string; role: "admin" | "staff"; password_hash: string; active: boolean }>(
      `select id, name, email, role, password_hash, active from users where email = $1`,
      [email],
    );
    if (!u || !u.active || !(await verifyPassword(password, u.password_hash))) {
      return jsonErr(req, "ইমেইল বা পাসওয়ার্ড মেলেনি।", "invalid_login", 401);
    }

    const token = generateApiToken();
    const row = await one<{ expires_at: string }>(
      `insert into sessions (token_hash, user_id, expires_at)
       values ($1, $2, now() + make_interval(days => $3))
       returning to_char(expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as expires_at`,
      [tokenHash(token), u.id, API_TOKEN_DAYS],
    );
    await query(`delete from sessions where expires_at < now()`).catch(() => {});

    return jsonOk(req, {
      token,
      expires_at: row?.expires_at ?? new Date(Date.now() + API_TOKEN_DAYS * 86400_000).toISOString(),
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
    });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
