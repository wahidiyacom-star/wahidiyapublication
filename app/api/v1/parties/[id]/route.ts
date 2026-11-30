import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiUser } from "@/lib/api-v1";
import { PARTY_KINDS } from "@/lib/constants";
import { one, query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "পার্টির ID সঠিক নয়।", "bad_request", 400);
  }

  try {
    const [party, dues, ledger] = await Promise.all([
      one<{
        id: number;
        name: string;
        kind: string;
        phone: string | null;
        email: string | null;
        address: string | null;
        default_discount: number;
        note: string | null;
        active: boolean;
        balance: number;
      }>(
        `select p.id, p.name, p.kind, p.phone, p.email, p.address,
                p.default_discount::float8 as default_discount, p.note, p.active,
                coalesce(pb.balance, 0)::float8 as balance
           from parties p left join party_balances pb on pb.party_id = p.id
          where p.id = $1`,
        [id],
      ),
      query<{ id: number; doc_no: string; doc_date: string; type: string; total: number; due: number }>(
        `select s.id, d.doc_no, to_char(d.doc_date, 'YYYY-MM-DD') as doc_date, s.type,
                s.total::float8 as total, s.due::float8 as due
           from invoice_status s join documents d on d.id = s.id
          where s.party_id = $1 and s.due > 0
          order by d.doc_date, d.id`,
        [id],
      ),
      query<{
        entry_date: string;
        source: string;
        source_id: number;
        ref_no: string;
        kind: string;
        amount: number;
        running: number;
      }>(
        `select to_char(entry_date, 'YYYY-MM-DD') as entry_date, source, source_id, ref_no, kind, amount, running
           from (
             select entry_date, source, source_id, ref_no, kind, amount::float8 as amount,
                    (sum(amount) over (order by entry_date, sort_id))::float8 as running, sort_id
               from party_ledger where party_id = $1
           ) x
          order by entry_date desc, sort_id desc
          limit 100`,
        [id],
      ),
    ]);

    if (!party) return jsonErr(req, "পার্টি পাওয়া যায়নি।", "not_found", 404);
    return jsonOk(req, { ...party, dues, ledger });
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "পার্টির ID সঠিক নয়।", "bad_request", 400);
  }

  const body = await parseJson<{
    name?: string;
    kind?: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    default_discount?: number;
    note?: string | null;
  }>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);

  const name = String(body.name ?? "").trim();
  const kind = String(body.kind ?? "individual").trim();
  const disc = Number(body.default_discount ?? 0);
  if (!name) return jsonErr(req, "পার্টির নাম লিখুন।", "bad_request", 400);
  if (!(kind in PARTY_KINDS)) return jsonErr(req, "পার্টির ধরন সঠিক নয়।", "bad_request", 400);
  if (!Number.isFinite(disc) || disc < 0 || disc > 100) {
    return jsonErr(req, "ছাড় ০ থেকে ১০০-এর মধ্যে হতে হবে।", "bad_request", 400);
  }

  try {
    const updated = await one(
      `update parties
          set name=$1, kind=$2, phone=$3, email=$4, address=$5, default_discount=$6, note=$7
        where id=$8
        returning id, name, kind, phone, email, address, default_discount::float8 as default_discount, note, active`,
      [
        name,
        kind,
        body.phone ? String(body.phone).trim() : null,
        body.email ? String(body.email).trim() : null,
        body.address ? String(body.address).trim() : null,
        disc,
        body.note ? String(body.note).trim() : null,
        id,
      ],
    );
    if (!updated) return jsonErr(req, "পার্টি পাওয়া যায়নি।", "not_found", 404);
    const bal = await one<{ balance: number }>(
      `select coalesce((select balance from party_balances where party_id = $1), 0)::float8 as balance`,
      [id],
    );
    return jsonOk(req, { ...updated, balance: bal?.balance ?? 0 });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
