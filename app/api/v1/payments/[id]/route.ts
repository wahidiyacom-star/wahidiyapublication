import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiAdmin, requireApiUser } from "@/lib/api-v1";
import { PAY_METHODS } from "@/lib/constants";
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
    const p = await one(
      `select pm.id, pm.pay_no, pm.direction, to_char(pm.pay_date, 'YYYY-MM-DD') as pay_date,
              pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.method,
              pm.reference, pm.note, pm.party_id, pa.name as party_name, pa.phone as party_phone,
              pa.address as party_address, pm.document_id, d.doc_no,
              coalesce(b.balance, 0)::float8 as party_balance_now
         from payments pm
         join parties pa on pa.id = pm.party_id
         left join documents d on d.id = pm.document_id
         left join party_balances b on b.party_id = pm.party_id
        where pm.id = $1`,
      [id],
    );
    if (!p) return jsonErr(req, "রসিদ পাওয়া যায়নি।", "not_found", 404);
    return jsonOk(req, { ...p, method_label: PAY_METHODS[p.method] ?? p.method });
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
