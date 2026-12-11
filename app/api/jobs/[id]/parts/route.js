import { isAuthorized, unauthorized } from "../../../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../../../lib/github.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PART_SIZE = 2 * 1024 * 1024;
const MAX_FILE_SIZE = 40 * 1024 * 1024;

export async function PUT(request, { params }) {
  if (!isAuthorized(request)) return unauthorized();
  if (!repositoryReady()) return setupError();
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) {
    return Response.json({ error: "معرّف المهمة غير صالح." }, { status: 400 });
  }

  const partIndex = Number(request.headers.get("x-part-index"));
  const totalParts = Number(request.headers.get("x-part-count"));
  const totalSize = Number(request.headers.get("x-file-size"));
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (
    !Number.isSafeInteger(partIndex) ||
    !Number.isSafeInteger(totalParts) ||
    !Number.isSafeInteger(totalSize) ||
    totalSize < 4 ||
    totalSize > MAX_FILE_SIZE ||
    totalParts !== Math.ceil(totalSize / PART_SIZE) ||
    partIndex < 0 ||
    partIndex >= totalParts
  ) {
    return Response.json({ error: "بيانات جزء الرفع غير صالحة." }, { status: 400 });
  }
  if (contentLength > PART_SIZE) {
    return Response.json({ error: "حجم جزء الرفع أكبر من الحد المسموح." }, { status: 413 });
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  const expectedSize = partIndex === totalParts - 1
    ? totalSize - partIndex * PART_SIZE
    : PART_SIZE;
  if (bytes.length !== expectedSize) {
    return Response.json({ error: `حجم الجزء ${partIndex + 1} غير مكتمل. أعد رفع هذا الجزء.` }, { status: 400 });
  }
  if (partIndex === 0 && (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50)) {
    return Response.json({ error: "الملف المرفوع ليس أرشيف ZIP صالحًا." }, { status: 400 });
  }

  const branch = `render/${id}`;
  const path = `render-inputs/${id}/part-${String(partIndex).padStart(5, "0")}.zipchunk`;

  try {
    const ref = await github(`/git/ref/heads/${branch}`);
    const parent = await github(`/git/commits/${ref.object.sha}`);
    const blob = await github("/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content: bytes.toString("base64"), encoding: "base64" }),
    });
    const tree = await github("/git/trees", {
      method: "POST",
      body: JSON.stringify({
        base_tree: parent.tree.sha,
        tree: [{ path, mode: "100644", type: "blob", sha: blob.sha }],
      }),
    });
    const commit = await github("/git/commits", {
      method: "POST",
      body: JSON.stringify({
        message: `Upload render source ${id} part ${partIndex + 1}/${totalParts}`,
        tree: tree.sha,
        parents: [ref.object.sha],
      }),
    });
    await github(`/git/refs/heads/${branch}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: commit.sha, force: true }),
    });

    return Response.json({ id, partIndex, receivedBytes: bytes.length });
  } catch (error) {
    console.error(`Could not upload part ${partIndex} for render ${id}:`, error);
    return Response.json({ error: `تعذر رفع الجزء ${partIndex + 1}: ${error.message}` }, { status: 502 });
  }
}
