import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiAdmin, requireApiUser } from "@/lib/api-v1";
import { one } from "@/lib/db";
import { getExpense } from "@/lib/expenses";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

async function idOf(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(req: Request, ctx: Ctx) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const id = await idOf(ctx);
  if (!id) return jsonErr(req, "খরচের ID সঠিক নয়।", "bad_request", 400);
  try {
    const e = await getExpense(id);
    return e ? jsonOk(req, e) : jsonErr(req, "খরচ পাওয়া যায়নি।", "not_found", 404);
  } catch (e) {
    return handleDbErr(req, e);
  }
}

// PUT /expenses/{id} — শুধু অ্যাডমিন
export async function PUT(req: Request, ctx: Ctx) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;
  const id = await idOf(ctx);
  if (!id) return jsonErr(req, "খরচের ID সঠিক নয়।", "bad_request", 400);
  const body = await parseJson<Record<string, unknown>>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);
  try {
    await one(`select save_expense($1::jsonb, $2, $3)`, [JSON.stringify(body), auth.user.id, id]);
    return jsonOk(req, await getExpense(id));
  } catch (e) {
    return handleDbErr(req, e);
  }
}

// DELETE /expenses/{id}?reason=… — শুধু অ্যাডমিন, কারণ লাগবে (রেকর্ড থাকে)
export async function DELETE(req: Request, ctx: Ctx) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;
  const id = await idOf(ctx);
  if (!id) return jsonErr(req, "খরচের ID সঠিক নয়।", "bad_request", 400);
  const reason = (new URL(req.url).searchParams.get("reason") ?? "").trim();
  if (!reason) return jsonErr(req, "মোছার কারণ লিখুন।", "bad_request", 400);
  try {
    const r = await one<{ no: string }>(`select delete_expense($1, $2, $3) as no`, [id, auth.user.id, reason]);
    return jsonOk(req, { deleted: true, exp_no: r?.no ?? null });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
