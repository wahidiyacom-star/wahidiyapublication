import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  try {
    const rows = await query<{ id: number; name: string; kind: string; address: string | null; copies: number }>(
      `select lo.id, lo.name, lo.kind, lo.address, coalesce(sum(s.qty), 0)::int as copies
         from locations lo
         left join stock_balance s on s.location_id = lo.id
        where lo.active
        group by lo.id
        order by (lo.kind <> 'warehouse'), lo.name`,
    );
    return jsonOk(req, rows);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
