import { randomUUID } from "node:crypto";
import { isAuthorized, unauthorized } from "../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../lib/github.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 40 * 1024 * 1024;
const BRANCH_PATTERN = /^[a-f0-9-]{36}$/;

export async function GET(request) {
  if (!isAuthorized(request)) return unauthorized();
  return Response.json({ ok: true });
}

export async function POST(request) {
  if (!isAuthorized(request)) return unauthorized();
  if (!repositoryReady()) return setupError();

  const form = await request.formData();
  const file = form.get("project");
  const entryPoint = String(form.get("entryPoint") || "src/index.ts").trim();
  const compositionId = String(form.get("compositionId") || "Composition").trim();

  if (!(file instanceof File) || !file.size) {
    return Response.json({ error: "اختر ملف ZIP صالحًا." }, { status: 400 });
  }
  if (file.size > MAX_FILE_SIZE) {
    return Response.json({ error: "الحجم الأقصى للملف 40 MB." }, { status: 413 });
  }
  if (!file.name.toLowerCase().endsWith(".zip")) {
    return Response.json({ error: "ارفع مشروع Remotion بصيغة ZIP." }, { status: 400 });
  }
  if (!/^[\w./-]{1,160}$/.test(entryPoint) || entryPoint.startsWith("/") || entryPoint.split("/").includes("..")) {
    return Response.json({ error: "مسار ملف الدخول غير صالح." }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(compositionId)) {
    return Response.json({ error: "معرّف الـComposition غير صالح." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) {
    return Response.json({ error: "الملف ليس أرشيف ZIP صالحًا." }, { status: 400 });
  }

  const id = randomUUID();
  const branch = `render/${id}`;
  const path = `render-inputs/${id}.zip`;

  try {
    const baseRef = await github("/git/ref/heads/main");
    const baseCommit = await github(`/git/commits/${baseRef.object.sha}`);
    const blob = await github("/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content: bytes.toString("base64"), encoding: "base64" }),
    });
    const tree = await github("/git/trees", {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseCommit.tree.sha,
        tree: [{ path, mode: "100644", type: "blob", sha: blob.sha }],
      }),
    });
    const commit = await github("/git/commits", {
      method: "POST",
      body: JSON.stringify({ message: `Add render source ${id}`, tree: tree.sha, parents: [baseRef.object.sha] }),
    });
    await github("/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
    });
    await github("/actions/workflows/render.yml/dispatches", {
      method: "POST",
      body: JSON.stringify({
        ref: branch,
        inputs: {
          job_id: id,
          archive_path: path,
          entry_point: entryPoint,
          composition_id: compositionId,
          python_script: "scripts/pre_render.py",
        },
      }),
    });

    return Response.json({ id, status: "queued", message: "تم رفع المشروع وإرسال المهمة إلى GitHub Actions." }, { status: 202 });
  } catch (error) {
    console.error("Could not dispatch render job:", error);
    return Response.json({ error: `تعذر بدء الرندر: ${error.message}` }, { status: 502 });
  }
}
