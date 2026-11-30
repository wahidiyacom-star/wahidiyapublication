import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { stockReport } from "@/lib/reports";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const location = url.searchParams.get("location") ?? "";
  const category = url.searchParams.get("category") ?? "";
  const producer = url.searchParams.get("producer") ?? "";

  try {
    const { locs, rows } = await stockReport(location, category, producer);
    return jsonOk(req, {
      locations: locs,
      books: rows.map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        isbn: b.isbn,
        category: b.category,
        cost: b.cost,
        mrp: b.mrp,
        by_location: locs.map((l, i) => ({ location_id: l.id, location: l.name, qty: b.byLoc[i] })),
        total: b.total,
        value: b.value,
      })),
    });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
