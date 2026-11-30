import {
  getDocumentDetail,
  handleDbErr,
  jsonErr,
  jsonOk,
  optionsResponse,
  parseJson,
  requireApiAdmin,
} from "@/lib/api-v1";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "চালান ID সঠিক নয়।", "bad_request", 400);
  }

  const body = await parseJson<{ reason?: string }>(req);
  const reason = String(body?.reason ?? "").trim();
  if (!reason) return jsonErr(req, "বাতিলের কারণ লিখুন।", "bad_request", 400);

  try {
    await one(`select void_document($1, $2, $3)`, [id, auth.user.id, reason]);
    const detail = await getDocumentDetail(id);
    return jsonOk(req, detail);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
