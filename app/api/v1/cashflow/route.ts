import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { cashFlow } from "@/lib/cashflow";
import { expenseRange } from "@/lib/expenses";

/** GET /cashflow?from=YYYY-MM-DD&to=YYYY-MM-DD — নগদ প্রবাহ বিবরণী (না দিলে চলতি মাস) */
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const p = new URL(req.url).searchParams;
  const { from, to } = expenseRange(p.get("from"), p.get("to"));
  try {
    return jsonOk(req, await cashFlow(from, to));
  } catch (e) {
    return handleDbErr(req, e);
  }
}
