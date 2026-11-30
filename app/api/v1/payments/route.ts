import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiUser } from "@/lib/api-v1";
import { PAY_METHODS } from "@/lib/constants";
import { one, query } from "@/lib/db";
import { isoDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const dir = url.searchParams.get("direction") ?? "";
  const party = url.searchParams.get("party") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const page = Math.max(1, Math.trunc(Number(url.searchParams.get("page"))) || 1);
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get("limit"))) || 30));

  try {
    const where = ["true"];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      where.push(sql.replaceAll("?", `$${params.length}`));
    };
    if (dir === "in" || dir === "out") add("pm.direction = ?", dir);
    if (party) add("pm.party_id = ?::int", party);
    if (from) add("pm.pay_date >= ?::date", from);
    if (to) add("pm.pay_date <= ?::date", to);
    const w = where.join(" and ");

    const [rows, count] = await Promise.all([
      query(
        `select pm.id, pm.pay_no, pm.direction, to_char(pm.pay_date, 'YYYY-MM-DD') as pay_date,
                pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.method,
                pm.reference, pm.note, pm.party_id, p.name as party, pm.document_id, d.doc_no
           from payments pm
           join parties p on p.id = pm.party_id
           left join documents d on d.id = pm.document_id
          where ${w}
          order by pm.pay_date desc, pm.id desc
          limit ${limit} offset ${(page - 1) * limit}`,
        params,
      ),
      one<{ n: number }>(`select count(*)::int as n from payments pm where ${w}`, params),
    ]);

    return jsonOk(req, {
      page,
      limit,
      total: count?.n ?? 0,
      items: rows.map((r) => ({ ...r, method_label: PAY_METHODS[r.method] ?? r.method })),
    });
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const body = await parseJson<{
    direction?: string;
    party_id?: number;
    amount?: number;
    waiver?: number;
    method?: string;
    pay_date?: string;
    reference?: string;
    note?: string;
    document_id?: number | null;
  }>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);

  const payload = {
    direction: String(body.direction ?? "in"),
    party_id: String(body.party_id ?? ""),
    pay_date: body.pay_date || isoDate(),
    amount: String(body.amount ?? 0),
    waiver: String(body.waiver ?? 0),
    method: String(body.method ?? "cash"),
    reference: String(body.reference ?? ""),
    note: String(body.note ?? ""),
    document_id: body.document_id ? String(body.document_id) : "",
  };

  try {
    const r = await one<{ id: number }>(`select post_payment($1::jsonb, $2) as id`, [
      JSON.stringify(payload),
      auth.user.id,
    ]);
    if (!r) return jsonErr(req, "রসিদ সেভ করা যায়নি।", "server_error", 500);
    const created = await one(
      `select pm.id, pm.pay_no, pm.direction, to_char(pm.pay_date, 'YYYY-MM-DD') as pay_date,
              pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.method,
              pm.reference, pm.note, pm.party_id, pa.name as party_name,
              pm.document_id, d.doc_no, coalesce(b.balance, 0)::float8 as party_balance_now
         from payments pm
         join parties pa on pa.id = pm.party_id
         left join documents d on d.id = pm.document_id
         left join party_balances b on b.party_id = pm.party_id
        where pm.id = $1`,
      [r.id],
    );
    return jsonOk(req, { ...created, method_label: PAY_METHODS[created?.method] ?? created?.method }, 201);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
