import { jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { DOC_TYPES, LOCATION_KINDS, PARTY_KINDS, PAY_METHODS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  return jsonOk(req, {
    doc_types: Object.fromEntries(Object.entries(DOC_TYPES).map(([k, v]) => [k, v.label])),
    party_kinds: PARTY_KINDS,
    pay_methods: PAY_METHODS,
    location_kinds: LOCATION_KINDS,
  });
}
