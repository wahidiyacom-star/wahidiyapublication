import {
  getDocumentDetail,
  handleDbErr,
  jsonErr,
  jsonOk,
  normalizeDocPayload,
  optionsResponse,
  parseJson,
  requireApiUser,
  type DocBody,
} from "@/lib/api-v1";
import { isDocType } from "@/lib/constants";
import { one } from "@/lib/db";
import { listDocuments } from "@/lib/queries";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const typeRaw = url.searchParams.get("type") ?? "";
  const statusRaw = url.searchParams.get("status") ?? "";
  const page = Math.max(1, Math.trunc(Number(url.searchParams.get("page"))) || 1);
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get("limit"))) || 30));

  try {
    const { rows, total } = await listDocuments({
      type: isDocType(typeRaw) ? typeRaw : "",
      q: url.searchParams.get("q") ?? "",
      party: url.searchParams.get("party") ?? "",
      location: url.searchParams.get("location") ?? "",
      from: url.searchParams.get("from") ?? "",
      to: url.searchParams.get("to") ?? "",
      status: ["posted", "void"].includes(statusRaw) ? statusRaw : "",
      limit,
      offset: (page - 1) * limit,
    });

    return jsonOk(req, {
      page,
      limit,
      total,
      items: rows.map((d) => ({
        ...d,
        doc_date: String(d.doc_date).slice(0, 10),
      })),
    });
  } catch (e) {
    return handleDbErr(req, e);
  }
}

export async function POST(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  const body = await parseJson<DocBody>(req);
  if (!body) return jsonErr(req, "JSON বডি সঠিক নয়।", "bad_request", 400);

  try {
    const norm = await normalizeDocPayload(body);
    if (!norm.ok) return jsonErr(req, norm.error, "bad_request", 400);

    const r = await one<{ id: number }>(`select post_document($1::jsonb, $2) as id`, [
      JSON.stringify(norm.payload),
      auth.user.id,
    ]);
    if (!r) return jsonErr(req, "চালান সেভ করা যায়নি।", "server_error", 500);
    const detail = await getDocumentDetail(r.id);
    return jsonOk(req, detail, 201);
  } catch (e) {
    return handleDbErr(req, e);
  }
}
