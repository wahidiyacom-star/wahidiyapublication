import { handleDbErr, jsonErr, jsonOk, normalizePhoneQuery, optionsResponse, parseJson, requireApiUser } from "@/lib/api-v1";
import { PARTY_KINDS } from "@/lib/constants";
import { one, query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const kind = (url.searchParams.get("kind") ?? "").trim();
  const all = url.searchParams.get("all") === "1";

  try {
    const where = [all ? "true" : "p.active"];
    const params: unknown[] = [];

    if (kind) {
      if (!(kind in PARTY_KINDS)) return jsonErr(req, "পার্টির ধরন সঠিক নয়।", "bad_request", 400);
      params.push(kind);
      where.push(`p.kind = $${params.length}`);
    }

    if (q) {
      const phoneQ = normalizePhoneQuery(q);
      params.push(`%${q}%`);
      const pName = `$${params.length}`;
      if (phoneQ && /\d/.test(phoneQ)) {
        params.push(`%${phoneQ}%`);
        const pPhone = `$${params.length}`;
        where.push(`(p.name ilike ${pName} or regexp_replace(coalesce(p.phone,''), '[^0-9]', '', 'g') like ${pPhone})`);
      } else {
        where.push(`(p.name ilike ${pName} or coalesce(p.phone,'') ilike ${pName})`);
      }
    }

    const rows = await query<{
      id: number;
      name: string;
      kind: string;
      phone: string | null;
      email: string | null;
      address: string | null;
      default_discount: number;
      active: boolean;
      balance: number;
    }>(
      `select p.id, p.name, p.kind, p.phone, p.email, p.address,
              p.default_discount::float8 as default_discount, p.active,
              coalesce(pb.balance, 0)::float8 as balance
         from parties p left join party_balances pb on pb.party_id = p.id
        where ${where.join(" and ")}
        order by p.name
        limit 500`,
      params,
    );
    return jsonOk(req, rows);
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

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
    const created = await one(
      `insert into parties (name, kind, phone, email, address, default_discount, note)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, name, kind, phone, email, address, default_discount::float8 as default_discount, note, active, 0::float8 as balance`,
      [
        name,
        kind,
        body.phone ? String(body.phone).trim() : null,
        body.email ? String(body.email).trim() : null,
        body.address ? String(body.address).trim() : null,
        disc,
        body.note ? String(body.note).trim() : null,
      ],
    );
    return jsonOk(req, created, 201);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
