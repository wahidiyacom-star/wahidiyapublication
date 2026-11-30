import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { PAY_METHODS } from "@/lib/constants";
import { defaultRange, paymentsReport } from "@/lib/reports";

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
    const rows = await paymentsReport(from, to);
    const items = rows.map((r) => ({
      ...r,
      pay_date: String(r.pay_date).slice(0, 10),
      method_label: PAY_METHODS[r.method] ?? r.method,
    }));
    const totals = items.reduce(
      (a, r) => {
        if (r.direction === "in") {
          a.in_amount += r.amount;
          a.in_waiver += r.waiver;
        } else {
          a.out_amount += r.amount;
          a.out_waiver += r.waiver;
        }
        return a;
      },
      { in_amount: 0, in_waiver: 0, out_amount: 0, out_waiver: 0 },
    );
    return jsonOk(req, { from, to, totals, items });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
