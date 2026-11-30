import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { PARTY_KINDS } from "@/lib/constants";
import { duesReport } from "@/lib/reports";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  try {
    const rows = await duesReport();
    return jsonOk(
      req,
      rows.map((r) => ({
        ...r,
        kind_label: PARTY_KINDS[r.kind] ?? r.kind,
        oldest: r.oldest ? String(r.oldest).slice(0, 10) : null,
        last_pay: r.last_pay ? String(r.last_pay).slice(0, 10) : null,
      })),
    );
  } catch (e) {
    return handleDbErr(req, e);
  }
}
