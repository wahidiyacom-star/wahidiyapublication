import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiUser } from "@/lib/api-v1";
import { one } from "@/lib/db";
import { expenseRange, getExpense, listExpenses } from "@/lib/expenses";

/** খরচের তালিকা ও নতুন খরচ — বিস্তারিত: docs/EXPENSES_API.md */
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

// GET /expenses?from=2026-12-01&to=2026-12-31&category=3&q=কুরিয়ার&page=1&limit=50
export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const p = new URL(req.url).searchParams;
  const { from, to } = expenseRange(p.get("from"), p.get("to"));
  const limit = Math.min(200, Math.max(1, Number(p.get("limit")) || 50));
  const page = Math.max(1, Number(p.get("page")) || 1);
  const cat = Number(p.get("category"));
  try {
    const r = await listExpenses({
      from, to, category: Number.isInteger(cat) && cat > 0 ? cat : null, q: p.get("q") ?? "", method: p.get("method") ?? "",
      limit, offset: (page - 1) * limit,
    });
    return jsonOk(req, { from, to, page, limit, total: r.total_count, total_amount: r.total_amount, items: r.items });
  } catch (e) {
    return handleDbErr(req, e);
  }
}

// POST /expenses {exp_date, category_id, amount, method, paid_to, reference, note}
export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const body = await parseJson<Record<string, unknown>>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);
  try {
    const r = await one<{ id: number }>(`select save_expense($1::jsonb, $2) as id`, [JSON.stringify(body), auth.user.id]);
    return jsonOk(req, await getExpense(r!.id), 201);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
