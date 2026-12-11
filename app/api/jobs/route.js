import { randomUUID } from "node:crypto";
import { isAuthorized, unauthorized } from "../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../lib/github.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 40 * 1024 * 1024;

export async function GET(request) {
  if (!isAuthorized(request)) return unauthorized();
  return Response.json({ ok: true });
}

export async function POST(request) {
  if (!isAuthorized(request)) return unauthorized();
  if (!repositoryReady()) return setupError();

  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "تعذر قراءة بيانات بدء الرفع. أعد المحاولة." }, { status: 400 });
  }

  const fileName = String(input.fileName || "");
  const fileSize = Number(input.fileSize);
  if (!fileName.toLowerCase().endsWith(".zip") || !Number.isSafeInteger(fileSize) || fileSize < 4) {
    return Response.json({ error: "اختر ملف ZIP صالحًا." }, { status: 400 });
  }
  if (fileSize > MAX_FILE_SIZE) {
    return Response.json({ error: "الحجم الأقصى للملف 40 MB." }, { status: 413 });
  }

  const id = randomUUID();
  const branch = `render/${id}`;
  const totalParts = Math.ceil(fileSize / (2 * 1024 * 1024));

  try {
    const baseRef = await github("/git/ref/heads/main");
    await github("/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseRef.object.sha }),
    });
    return Response.json({
      id,
      status: "uploading",
      totalParts,
      message: "تم بدء رفع المشروع على دفعات صغيرة.",
    }, { status: 201 });
  } catch (error) {
    console.error("Could not initialize render upload:", error);
    return Response.json({ error: `تعذر بدء رفع المشروع: ${error.message}` }, { status: 502 });
  }
}
