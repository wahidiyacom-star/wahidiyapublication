import {
  getDocumentDetail,
  handleDbErr,
  jsonErr,
  jsonOk,
  normalizeDocPayload,
  optionsResponse,
  parseJson,
  requireApiAdmin,
  requireApiUser,
  type DocBody,
} from "@/lib/api-v1";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "চালান ID সঠিক নয়।", "bad_request", 400);
  }

  try {
    const detail = await getDocumentDetail(id);
    if (!detail) return jsonErr(req, "চালান পাওয়া যায়নি।", "not_found", 404);
    return jsonOk(req, detail);
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "চালান ID সঠিক নয়।", "bad_request", 400);
  }

  const body = await parseJson<Record<string, unknown>>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);

  try {
    const existing = await one<{ type: string }>(`select type from documents where id = $1`, [id]);
    if (!existing) return jsonErr(req, "চালান পাওয়া যায়নি।", "not_found", 404);

    const norm = await normalizeDocPayload(body as DocBody, existing.type);
    if (!norm.ok) return jsonErr(req, norm.error, "bad_request", 400);

    await one(`select update_document($1, $2::jsonb, $3)`, [id, JSON.stringify(norm.payload), auth.user.id]);
    const detail = await getDocumentDetail(id);
    return jsonOk(req, detail);
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin(req);
  if (auth instanceof Response) return auth;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonErr(req, "চালান ID সঠিক নয়।", "bad_request", 400);
  }

  const url = new URL(req.url);
  let reason = (url.searchParams.get("reason") ?? "").trim();
  if (!reason) {
    const body = await parseJson<{ reason?: string }>(req);
    reason = String(body?.reason ?? "").trim();
  }
  if (!reason) return jsonErr(req, "মোছার কারণ লিখুন।", "bad_request", 400);

  try {
    const r = await one<{ doc_no: string }>(`select delete_document($1, $2, $3) as doc_no`, [id, auth.user.id, reason]);
    return jsonOk(req, { ok: true, doc_no: r?.doc_no ?? "" });
  } catch (e) {
    return handleDbErr(req, e);
  }
}
