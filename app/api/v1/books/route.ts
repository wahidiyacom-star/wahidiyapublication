import { handleDbErr, jsonErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const locRaw = (url.searchParams.get("location") ?? "").trim();
  const all = url.searchParams.get("all") === "1";

  let locationId: number | null = null;
  if (locRaw) {
    locationId = Number(locRaw);
    if (!Number.isInteger(locationId) || locationId <= 0) {
      return jsonErr(req, "লোকেশন ID সঠিক নয়।", "bad_request", 400);
    }
  }

  try {
    const params: unknown[] = [];
    const where: string[] = [];
    if (!all) where.push("b.active");
    if (q) {
      params.push(`%${q}%`);
      const p = `$${params.length}`;
      where.push(`(b.title ilike ${p} or b.author ilike ${p} or b.isbn ilike ${p} or coalesce(b.translator,'') ilike ${p})`);
    }
    const locFilter = locationId ? (params.push(locationId), `where location_id = $${params.length}`) : "";
    const w = where.length ? `where ${where.join(" and ")}` : "";

    const rows = await query<{
      id: number;
      title: string;
      author: string;
      isbn: string | null;
      category: string | null;
      mrp: number;
      cost: number;
      sale_rate: number;
      wholesale_rate: number;
      producer_id: number | null;
      reorder_level: number;
      active: boolean;
      stock: number;
    }>(
      `select b.id, b.title, b.author, b.isbn, b.category,
              b.mrp::float8 as mrp, b.cost::float8 as cost,
              b.sale_rate::float8 as sale_rate, b.wholesale_rate::float8 as wholesale_rate,
              b.producer_id, b.reorder_level, b.active,
              coalesce(st.qty, 0)::int as stock
         from books b
         left join (
           select book_id, sum(qty)::int as qty from stock_balance ${locFilter} group by book_id
         ) st on st.book_id = b.id
         ${w}
        order by b.title
        limit 500`,
      params,
    );
    return jsonOk(req, rows);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
