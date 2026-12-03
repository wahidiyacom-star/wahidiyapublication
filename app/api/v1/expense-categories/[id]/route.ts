import { handleDbErr, jsonErr, jsonOk, optionsResponse, parseJson, requireApiAdmin } from "@/lib/api-v1";
import { one } from "@/lib/db";
import { expenseCategories } from "@/lib/expenses";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

// PUT /expense-categories/{id} {name?, sort?, active?} — নাম বদল / বন্ধ / চালু (অ্যাডমিন)
// খাত মোছা হয় না (পুরনো খরচের রেকর্ড ঠিক রাখতে) — active:false দিয়ে বন্ধ করুন
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return jsonErr(req, "খাতের ID সঠিক নয়।", "bad_request", 400);
  const b = await parseJson<{ name?: string; sort?: number; active?: boolean }>(req);
  if (!b) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);
  const name = b.name === undefined ? null : String(b.name).trim();
  if (name !== null && (!name || name.length > 60)) return jsonErr(req, "খাতের নাম সঠিক নয়।", "bad_request", 400);
  try {
    const r = await one<{ id: number }>(
      `update expense_categories set name = coalesce($2, name), sort = coalesce($3::int, sort), active = coalesce($4::boolean, active)
        where id = $1 returning id`,
      [id, name, b.sort === undefined ? null : Number(b.sort), typeof b.active === "boolean" ? b.active : null]);
    if (!r) return jsonErr(req, "খাত পাওয়া যায়নি।", "not_found", 404);
    return jsonOk(req, (await expenseCategories(true)).find((c) => c.id === id));
  } catch (e) {
    if ((e as { code?: string })?.code === "23505" || String((e as Error)?.message ?? "").includes("expense_categories_name_uq")) return jsonErr(req, "এই নামে খাত আগে থেকেই আছে।", "invalid", 422);
    return handleDbErr(req, e);
  }
}
