import { jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;
  const org = await getOrg();
  return jsonOk(req, {
    user: auth.user,
    org: {
      name: org.displayName,
      name_en: org.name_en,
      tagline: org.tagline,
      address: org.address,
      phone: org.phone,
      email: org.email,
      website: org.website,
      trade_license: org.trade_license,
      bin: org.bin,
      invoice_note: org.invoice_note,
    },
  });
}
