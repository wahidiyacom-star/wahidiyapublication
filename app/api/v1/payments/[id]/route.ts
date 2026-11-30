import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiAdmin, requireApiUser } from "@/lib/api-v1";
import { receiptInfo } from "@/lib/receipt";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "রসিদ ID সঠিক নয়।", "bad_request", 400);
  }

  try {
    const p = await receiptInfo(id);
    if (!p) return jsonErr(req, "রসিদ পাওয়া যায়নি।", "not_found", 404);
    return jsonOk(req, p);
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "রসিদ ID সঠিক নয়।", "bad_request", 400);
  }

  const url = new URL(req.url);
  let reason = (url.searchParams.get("reason") ?? "").trim();
  if (!reason) {
    const body = await parseJson<{ reason?: string }>(req);
    reason = String(body?.reason ?? "").trim();
  }
  if (!reason) reason = "অ্যাডমিন কর্তৃক বাতিল";

  try {
    const r = await one<{ no: string }>(`select delete_payment($1, $2, $3) as no`, [id, auth.user.id, reason]);
    return jsonOk(req, { ok: true, pay_no: r?.no ?? "" });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
