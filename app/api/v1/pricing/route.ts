import { computeLinePricing, handleDbErr, jsonErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { isDocType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const typeRaw = url.searchParams.get("type") ?? "dispatch";
  if (!isDocType(typeRaw)) {
    return jsonErr(req, "চালানের ধরন সঠিক নয়।", "bad_request", 400);
  }

  const partyRaw = url.searchParams.get("party_id");
  const partyId = partyRaw ? Number(partyRaw) : null;
  if (partyRaw && (!Number.isInteger(partyId) || (partyId ?? 0) <= 0)) {
    return jsonErr(req, "পার্টির ID সঠিক নয়।", "bad_request", 400);
  }

  const bookIds = (url.searchParams.get("book_ids") ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

  try {
    const prices = await computeLinePricing(typeRaw, partyId, bookIds);
    return jsonOk(req, prices);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
