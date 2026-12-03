import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiAdmin, requireApiUser } from "@/lib/api-v1";
import { one } from "@/lib/db";
import { expenseCategories } from "@/lib/expenses";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

// GET /expense-categories?all=1 (all=1 দিলে বন্ধ খাতও)
export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  try {
    return jsonOk(req, await expenseCategories(new URL(req.url).searchParams.get("all") === "1"));
  } catch (e) {
    return handleDbErr(req, e);
  }
}

// POST /expense-categories {name, sort?} — শুধু অ্যাডমিন
export async function POST(req: Request) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;
  const b = await parseJson<{ name?: string; sort?: number }>(req);
  const name = String(b?.name ?? "").trim();
  if (!name) return jsonErr(req, "খাতের নাম লিখুন।", "bad_request", 400);
  if (name.length > 60) return jsonErr(req, "খাতের নাম ৬০ অক্ষরের মধ্যে রাখুন।", "bad_request", 400);
  try {
    const r = await one<{ id: number }>(
      `insert into expense_categories (name, sort) values ($1, coalesce($2::int, 500)) returning id`,
      [name, Number.isFinite(Number(b?.sort)) && b?.sort !== undefined ? Number(b.sort) : null]);
    const all = await expenseCategories(true);
    return jsonOk(req, all.find((c) => c.id === r!.id), 201);
  } catch (e) {
    if ((e as { code?: string })?.code === "23505" || String((e as Error)?.message ?? "").includes("expense_categories_name_uq")) return jsonErr(req, "এই নামে খাত আগে থেকেই আছে।", "invalid", 422);
    return handleDbErr(req, e);
  }
}
