import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { defaultRange, salesReport } from "@/lib/reports";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const { from, to } = defaultRange(url.searchParams.get("from") ?? "", url.searchParams.get("to") ?? "");
  const producer = url.searchParams.get("producer") ?? "";

  try {
    const items = await salesReport(from, to, producer);
    const totals = items.reduce(
      (a, r) => ({
        sold: a.sold + r.sold,
        returned: a.returned + r.returned,
        net_copies: a.net_copies + (r.sold - r.returned),
        value: Math.round((a.value + r.value) * 100) / 100,
        cost: Math.round((a.cost + r.cost) * 100) / 100,
      }),
      { sold: 0, returned: 0, net_copies: 0, value: 0, cost: 0 },
    );
    return jsonOk(req, { from, to, totals, items });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
