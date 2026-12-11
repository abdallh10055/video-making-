import { isAuthorized, unauthorized } from "../../../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../../../lib/github.js";

export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 40 * 1024 * 1024;
const PART_SIZE = 2 * 1024 * 1024;

export async function POST(request, { params }) {
  if (!isAuthorized(request)) return unauthorized();
  if (!repositoryReady()) return setupError();
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) {
    return Response.json({ error: "معرّف المهمة غير صالح." }, { status: 400 });
  }

  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "تعذر قراءة إعدادات بدء الرندر." }, { status: 400 });
  }

  const fileSize = Number(input.fileSize);
  const totalParts = Number(input.totalParts);
  const entryPoint = String(input.entryPoint || "src/index.ts").trim();
  const compositionId = String(input.compositionId || "Composition").trim();
  if (
    !Number.isSafeInteger(fileSize) ||
    fileSize < 4 ||
    fileSize > MAX_FILE_SIZE ||
    totalParts !== Math.ceil(fileSize / PART_SIZE)
  ) {
    return Response.json({ error: "حجم الملف أو عدد الأجزاء غير صالح." }, { status: 400 });
  }
  if (!/^[\w./-]{1,160}$/.test(entryPoint) || entryPoint.startsWith("/") || entryPoint.split("/").includes("..")) {
    return Response.json({ error: "مسار ملف الدخول غير صالح." }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(compositionId)) {
    return Response.json({ error: "معرّف الـComposition غير صالح." }, { status: 400 });
  }

  const branch = `render/${id}`;
  const archivePath = `render-inputs/${id}`;

  try {
    const ref = await github(`/git/ref/heads/${branch}`);
    const commit = await github(`/git/commits/${ref.object.sha}`);
    const tree = await github(`/git/trees/${commit.tree.sha}?recursive=1`);
    const presentParts = new Set(
      tree.tree
        .filter((item) => item.path.startsWith(`${archivePath}/part-`) && item.path.endsWith(".zipchunk"))
        .map((item) => item.path),
    );
    for (let index = 0; index < totalParts; index += 1) {
      const expectedPath = `${archivePath}/part-${String(index).padStart(5, "0")}.zipchunk`;
      if (!presentParts.has(expectedPath)) {
        return Response.json({ error: `لم يصل الجزء ${index + 1} من ${totalParts}. أعد رفع المشروع.` }, { status: 409 });
      }
    }

    await github("/actions/workflows/render.yml/dispatches", {
      method: "POST",
      body: JSON.stringify({
        ref: branch,
        inputs: {
          job_id: id,
          archive_path: archivePath,
          part_count: String(totalParts),
          entry_point: entryPoint,
          composition_id: compositionId,
          python_script: "scripts/pre_render.py",
        },
      }),
    });

    return Response.json({
      id,
      status: "queued",
      message: "اكتمل رفع المشروع وأُرسلت المهمة إلى GitHub Actions.",
    }, { status: 202 });
  } catch (error) {
    console.error("Could not finalize render upload:", error);
    return Response.json({ error: `اكتمل الرفع لكن تعذر بدء الرندر: ${error.message}` }, { status: 502 });
  }
}
