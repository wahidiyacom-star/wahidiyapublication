import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { defaultRange, giftsReport } from "@/lib/reports";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const { from, to } = defaultRange(url.searchParams.get("from") ?? "", url.searchParams.get("to") ?? "");

  try {
    const { docs, byBook, byRecipient } = await giftsReport(from, to);
    const totals = docs.reduce(
      (a, g) => ({
        copies: a.copies + g.copies,
        cost_value: Math.round((a.cost_value + g.cost_value) * 100) / 100,
        mrp_value: Math.round((a.mrp_value + g.mrp_value) * 100) / 100,
      }),
      { copies: 0, cost_value: 0, mrp_value: 0 },
    );
    return jsonOk(req, {
      from,
      to,
      totals,
      docs: docs.map((d) => ({ ...d, doc_date: String(d.doc_date).slice(0, 10) })),
      byBook,
      byRecipient,
    });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
