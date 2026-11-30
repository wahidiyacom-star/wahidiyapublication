import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { PARTY_KINDS } from "@/lib/constants";
import { defaultRange, partyReport } from "@/lib/reports";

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
    const rows = await partyReport(from, to);
    const items = rows.map((r) => ({
      ...r,
      kind_label: PARTY_KINDS[r.kind] ?? r.kind,
      net_copies: r.sold - r.returned,
      net_value: Math.round((r.out_value - r.ret_value) * 100) / 100,
    }));
    return jsonOk(req, { from, to, items });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
