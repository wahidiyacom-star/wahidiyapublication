import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { User } from "./auth";
import { DOC_TYPES, PAY_METHODS, isDocType, type DocType } from "./constants";
import { one, query, userMessage } from "./db";
import { isoDate } from "./format";

export const API_TOKEN_DAYS = 60;

export function tokenHash(t: string): string {
  return createHash("sha256").update(t).digest("hex");
}

export function generateApiToken(): string {
  return randomBytes(32).toString("base64url");
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const rawAllow = (process.env.API_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };

  if (origin) {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const isSameOrigin = Boolean(host && (origin === `https://${host}` || origin === `http://${host}`));
    if (isSameOrigin || rawAllow.includes(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
    }
  }
  return headers;
}

export function optionsResponse(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export function jsonOk(req: Request, data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { ...corsHeaders(req), "Cache-Control": "no-store" },
  });
}

export function jsonErr(req: Request, error: string, code: string, status: number) {
  return NextResponse.json(
    { error, code },
    { status, headers: { ...corsHeaders(req), "Cache-Control": "no-store" } },
  );
}

export function handleDbErr(req: Request, e: unknown) {
  const err = e as { message?: string; code?: string };
  const msg = err?.message ?? String(e);
  if (msg.includes("USER:")) {
    return jsonErr(req, userMessage(e), "invalid", 422);
  }
  if (err?.code === "23505" || err?.code === "23503" || err?.code === "23514") {
    return jsonErr(req, userMessage(e), "invalid", 422);
  }
  console.error("[api/v1]", e);
  return jsonErr(req, "সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "server_error", 500);
}

export async function getApiAuth(req: Request): Promise<{ user: User; tokenHash: string } | null> {
  const auth = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m) return null;
  const hash = tokenHash(m[1].trim());
  const user = await one<User>(
    `select u.id, u.name, u.email, u.role
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.active`,
    [hash],
  );
  if (!user) return null;
  return { user, tokenHash: hash };
}

export async function requireApiUser(req: Request): Promise<{ user: User; tokenHash: string } | Response> {
  const auth = await getApiAuth(req);
  if (!auth) {
    return jsonErr(req, "অনুমোদিত নয়। অনুগ্রহ করে আবার লগইন করুন।", "unauthorized", 401);
  }
  return auth;
}

export async function requireApiAdmin(req: Request): Promise<{ user: User; tokenHash: string } | Response> {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  if (auth.user.role !== "admin") {
    return jsonErr(req, "এই কাজটি শুধু অ্যাডমিন করতে পারেন।", "forbidden", 403);
  }
  return auth;
}

export async function parseJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export function toLatinDigits(s: string): string {
  return s.replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
}

export function normalizePhoneQuery(raw: string): string {
  let d = toLatinDigits(raw).replace(/[\s\-()]/g, "");
  if (d.startsWith("+880")) d = "0" + d.slice(4);
  else if (d.startsWith("880") && d.length >= 12) d = "0" + d.slice(3);
  return d;
}

const WHOLESALE_KINDS = ["distributor", "bookshop", "producer", "press"];
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function computeLinePricing(
  type: DocType,
  partyId: number | null,
  bookIds: number[],
): Promise<
  { book_id: number; unit_price: number; discount_pct: number; sale_price: number; own: boolean }[]
> {
  if (bookIds.length === 0) return [];
  const [books, party] = await Promise.all([
    query<{
      id: number;
      mrp: number;
      cost: number;
      sale_rate: number;
      wholesale_rate: number;
      producer_id: number | null;
      stock_price: number;
    }>(
      `select b.id, b.mrp::float8 as mrp, b.cost::float8 as cost,
              b.sale_rate::float8 as sale_rate, b.wholesale_rate::float8 as wholesale_rate,
              b.producer_id, coalesce(lr.unit_price, b.cost)::float8 as stock_price
         from books b
         left join (
           select distinct on (l.book_id) l.book_id, l.unit_price
             from documents d join document_lines l on l.document_id = d.id
            where d.type = 'receive' and d.status = 'posted' and l.unit_price > 0
            order by l.book_id, d.doc_date desc, d.id desc
         ) lr on lr.book_id = b.id
        where b.id = any($1::int[])`,
      [bookIds],
    ),
    partyId
      ? one<{ id: number; kind: string; default_discount: number }>(
          `select id, kind, default_discount::float8 as default_discount from parties where id = $1`,
          [partyId],
        )
      : Promise.resolve(null),
  ]);

  const byId = new Map(books.map((b) => [b.id, b]));
  return bookIds
    .filter((id) => byId.has(id))
    .map((id) => {
      const b = byId.get(id)!;
      if (type === "receive") {
        const rate = r2(b.stock_price || b.cost);
        return { book_id: id, unit_price: rate, discount_pct: 0, sale_price: rate, own: false };
      }
      if (type === "gift") {
        return { book_id: id, unit_price: r2(b.mrp), discount_pct: 100, sale_price: 0, own: false };
      }
      if (type === "transfer" || type === "adjust") {
        return { book_id: id, unit_price: 0, discount_pct: 0, sale_price: 0, own: false };
      }
      if (b.producer_id && partyId && b.producer_id === partyId) {
        return { book_id: id, unit_price: r2(b.mrp), discount_pct: 100, sale_price: 0, own: true };
      }
      if (party && party.default_discount > 0) {
        const d = r2(party.default_discount);
        const sale = r2(b.mrp * (1 - d / 100));
        return { book_id: id, unit_price: r2(b.mrp), discount_pct: d, sale_price: sale, own: false };
      }
      const rate = party && WHOLESALE_KINDS.includes(party.kind) ? b.wholesale_rate : b.sale_rate;
      const sale = r2(rate > 0 ? rate : b.mrp);
      const disc = b.mrp > 0 ? r2(Math.min(100, Math.max(0, (1 - sale / b.mrp) * 100))) : 0;
      return { book_id: id, unit_price: r2(b.mrp), discount_pct: disc, sale_price: sale, own: false };
    });
}

export async function getDocumentDetail(id: number) {
  const [d, lines, charges, pays, st, afterPays] = await Promise.all([
    one(
      `select d.id, d.doc_no, d.type, to_char(d.doc_date, 'YYYY-MM-DD') as doc_date,
              d.status, d.on_account, d.reference, d.note, d.void_reason,
              d.from_location_id, fl.name as from_location,
              d.to_location_id, tl.name as to_location,
              d.party_id, p.name as party_name, p.phone as party_phone, p.address as party_address
         from documents d
         left join parties p on p.id = d.party_id
         left join locations fl on fl.id = d.from_location_id
         left join locations tl on tl.id = d.to_location_id
        where d.id = $1`,
      [id],
    ),
    query<{
      book_id: number;
      title: string;
      author: string;
      isbn: string | null;
      qty: number;
      unit_price: number;
      discount_pct: number;
      sale_price: number;
      own: boolean;
      unit_cost: number;
    }>(
      `select l.book_id, b.title, b.author, b.isbn, l.qty,
              l.unit_price::float8 as unit_price, l.discount_pct::float8 as discount_pct,
              l.sale_price::float8 as sale_price,
              (b.producer_id is not null and b.producer_id = d.party_id and d.type in ('dispatch','return')) as own,
              coalesce(l.unit_cost, b.cost)::float8 as unit_cost
         from document_lines l join books b on b.id = l.book_id join documents d on d.id = l.document_id
        where l.document_id = $1 order by l.id`,
      [id],
    ),
    query<{ label: string; amount: number; kind: string }>(
      `select label, amount::float8 as amount, kind from document_charges where document_id = $1 order by id`,
      [id],
    ),
    query<{
      id: number;
      pay_no: string;
      pay_date: string;
      amount: number;
      waiver: number;
      method: string;
      direction: string;
      with_doc: boolean;
    }>(
      `select id, pay_no, to_char(pay_date, 'YYYY-MM-DD') as pay_date,
              amount::float8 as amount, waiver::float8 as waiver, method, direction, with_doc
         from payments where document_id = $1 order by with_doc desc, pay_date, id`,
      [id],
    ),
    one<{ due: number | null; balance: number | null }>(
      `with d as (select party_id from documents where id = $1)
       select (select s.due::float8 from invoice_status s where s.party_id = (select party_id from d) and s.id = $1) as due,
              (select balance::float8 from party_balances where party_id = (select party_id from d)) as balance`,
      [id],
    ),
    // চালানের পরে পার্টির সাধারণ আদায় (কোনো চালানে যুক্ত নয়)
    query<{ id: number; pay_no: string; pay_date: string; amount: number }>(
      `select pm.id, pm.pay_no, to_char(pm.pay_date, 'YYYY-MM-DD') as pay_date, (pm.amount + pm.waiver)::float8 as amount
         from payments pm join documents d on d.id = $1
        where pm.party_id = d.party_id and pm.document_id is null and pm.pay_date >= d.doc_date
          and pm.direction = case d.type when 'dispatch' then 'in' else 'out' end
        order by pm.pay_date, pm.id limit 4`,
      [id],
    ),
  ]);

  if (!d) return null;
  const type = isDocType(d.type) ? d.type : "adjust";
  const isGift = type === "gift";
  const gross = r2(lines.reduce((a, l) => a + (l.own ? 0 : Math.abs(l.qty) * l.unit_price), 0));
  const net = r2(lines.reduce((a, l) => a + Math.abs(l.qty) * l.sale_price, 0));
  const chargesTotal = r2(charges.reduce((a, c) => a + c.amount, 0));
  const payable = r2(net + chargesTotal);
  const paidHere = r2(pays.reduce((a, p) => a + p.amount, 0));
  const copies = lines.reduce((a, l) => a + Math.abs(l.qty), 0);
  const costValue = r2(lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_cost, 0));
  const giftMrpValue = isGift ? r2(lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_price, 0)) : 0;

  return {
    id: d.id,
    doc_no: d.doc_no,
    type,
    type_label: DOC_TYPES[type].label,
    doc_date: d.doc_date,
    status: d.status,
    on_account: Boolean(d.on_account),
    reference: d.reference,
    note: d.note,
    void_reason: d.void_reason,
    party_id: d.party_id,
    party_name: d.party_name,
    party_phone: d.party_phone,
    party_address: d.party_address,
    from_location_id: d.from_location_id,
    from_location: d.from_location,
    to_location_id: d.to_location_id,
    to_location: d.to_location,
    lines: lines.map((l) => ({
      book_id: l.book_id,
      title: l.title,
      author: l.author,
      isbn: l.isbn,
      qty: l.qty,
      unit_price: l.unit_price,
      discount_pct: l.discount_pct,
      sale_price: l.sale_price,
      line_total: r2(Math.abs(l.qty) * l.sale_price),
      own: l.own,
    })),
    charges: charges.map((c) => ({
      label: c.label,
      amount: Math.abs(c.amount),
      signed_amount: c.amount,
      kind: c.kind,
    })),
    payments: pays.map((p) => ({
      ...p,
      method_label: PAY_METHODS[p.method] ?? p.method,
    })),
    later_receipts: afterPays,
    totals: {
      copies,
      gross,
      discount: r2(Math.max(0, gross - net)),
      net,
      charges: chargesTotal,
      payable,
      paid_here: paidHere,
      // টাকার হিসাব: চালানের সাথে (with_doc), পরে এই চালানের জন্য নেওয়া, আর অন্য আদায় থেকে সমন্বয়
      paid_with_doc: r2(pays.filter((p) => p.with_doc).reduce((a, p) => a + p.amount, 0)),
      paid_later: r2(pays.filter((p) => !p.with_doc).reduce((a, p) => a + p.amount + p.waiver, 0)),
      other_settled: st?.due != null
        ? r2(Math.max(0, payable - pays.reduce((a, p) => a + p.amount + p.waiver, 0) - st.due)) : 0,
      due: st?.due ?? null,
      party_balance: st?.balance ?? 0,
      cost_value: costValue,
      gift_mrp_value: giftMrpValue,
    },
  };
}

export type DocLineIn = {
  book_id?: number;
  qty?: number;
  unit_price?: number;
  discount_pct?: number;
  sale_price?: number;
};

export type DocChargeIn = {
  kind?: string;
  label?: string;
  amount?: number;
};

export type DocBody = {
  type?: string;
  party_id?: number | null;
  from_location_id?: number | null;
  to_location_id?: number | null;
  doc_date?: string;
  reference?: string | null;
  note?: string | null;
  lines?: DocLineIn[];
  charges?: DocChargeIn[];
  payment?: { amount?: number; method?: string; reference?: string } | null;
};

export async function normalizeDocPayload(
  body: DocBody,
  fallbackType?: string,
): Promise<{ ok: true; payload: Record<string, unknown> } | { ok: false; error: string }> {
  const typeRaw = fallbackType ?? String(body.type ?? "dispatch");
  if (!isDocType(typeRaw)) return { ok: false, error: "অজানা লেনদেনের ধরন।" };
  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    return { ok: false, error: "অন্তত একটি বই যোগ করুন।" };
  }

  const partyId = body.party_id ? Number(body.party_id) : null;
  const bookIds = body.lines.map((l) => Number(l.book_id)).filter((n) => Number.isInteger(n) && n > 0);
  const pricedDefaults = await computeLinePricing(typeRaw, partyId, bookIds);
  const priceMap = new Map(pricedDefaults.map((p) => [p.book_id, p]));

  const lines = body.lines.map((l) => {
    const bookId = Number(l.book_id);
    const def = priceMap.get(bookId);
    const hasCustomSale = l.sale_price !== undefined && l.sale_price !== null;
    const hasCustomDisc = l.discount_pct !== undefined && l.discount_pct !== null;
    const unitPrice = l.unit_price !== undefined && l.unit_price !== null ? Number(l.unit_price) : def?.unit_price;

    if (def?.own) {
      return { book_id: bookId, qty: Math.trunc(Number(l.qty)), unit_price: unitPrice ?? 0, discount_pct: 100, sale_price: 0 };
    }
    if (hasCustomSale) {
      return {
        book_id: bookId,
        qty: Math.trunc(Number(l.qty)),
        unit_price: unitPrice ?? 0,
        sale_price: Number(l.sale_price),
      };
    }
    if (hasCustomDisc) {
      return {
        book_id: bookId,
        qty: Math.trunc(Number(l.qty)),
        unit_price: unitPrice ?? 0,
        discount_pct: Number(l.discount_pct),
      };
    }
    return {
      book_id: bookId,
      qty: Math.trunc(Number(l.qty)),
      unit_price: unitPrice ?? 0,
      discount_pct: def?.discount_pct ?? 0,
      sale_price: def?.sale_price ?? 0,
    };
  });

  return {
    ok: true,
    payload: {
      type: typeRaw,
      doc_date: body.doc_date || isoDate(),
      from_location_id: body.from_location_id ?? null,
      to_location_id: body.to_location_id ?? null,
      party_id: partyId,
      reference: body.reference ?? "",
      note: body.note ?? "",
      lines,
      charges: Array.isArray(body.charges) ? body.charges : [],
      payment: body.payment ?? null,
    },
  };
}
