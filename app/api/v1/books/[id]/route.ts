import { handleDbErr, jsonErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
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
    return jsonErr(req, "বইয়ের ID সঠিক নয়।", "bad_request", 400);
  }

  try {
    const [book, stock] = await Promise.all([
      one<{
        id: number;
        title: string;
        subtitle: string | null;
        author: string;
        translator: string | null;
        isbn: string | null;
        edition: string | null;
        category: string | null;
        format: string;
        pages: number | null;
        pub_year: number | null;
        mrp: number;
        cost: number;
        sale_rate: number;
        sale_discount: number;
        wholesale_rate: number;
        wholesale_discount: number;
        producer_id: number | null;
        producer_name: string | null;
        reorder_level: number;
        active: boolean;
      }>(
        `select b.id, b.title, b.subtitle, b.author, b.translator, b.isbn, b.edition, b.category,
                b.format, b.pages, b.pub_year, b.mrp::float8 as mrp, b.cost::float8 as cost,
                b.sale_rate::float8 as sale_rate, b.sale_discount::float8 as sale_discount,
                b.wholesale_rate::float8 as wholesale_rate, b.wholesale_discount::float8 as wholesale_discount,
                b.producer_id, p.name as producer_name, b.reorder_level, b.active
           from books b left join parties p on p.id = b.producer_id
          where b.id = $1`,
        [id],
      ),
      query<{ location_id: number; location: string; kind: string; qty: number }>(
        `select lo.id as location_id, lo.name as location, lo.kind, coalesce(s.qty, 0)::int as qty
           from locations lo left join stock_balance s on s.location_id = lo.id and s.book_id = $1
          where lo.active or coalesce(s.qty, 0) <> 0
          order by lo.name`,
        [id],
      ),
    ]);

    if (!book) return jsonErr(req, "বই পাওয়া যায়নি।", "not_found", 404);
    const stockTotal = stock.reduce((a, s) => a + s.qty, 0);
    return jsonOk(req, { ...book, stock, stock_total: stockTotal });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
