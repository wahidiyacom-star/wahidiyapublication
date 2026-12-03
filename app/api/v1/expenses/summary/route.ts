import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { expenseRange, expenseSummary } from "@/lib/expenses";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

// GET /expenses/summary?from=&to= → খাতভিত্তিক খরচ + লাভ-ক্ষতি
export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const p = new URL(req.url).searchParams;
  const { from, to } = expenseRange(p.get("from"), p.get("to"));
  try {
    return jsonOk(req, await expenseSummary(from, to));
  } catch (e) {
    return handleDbErr(req, e);
  }
}
