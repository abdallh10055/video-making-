import { isAuthorized, unauthorized } from "../../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../../lib/github.js";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  if (!isAuthorized(request)) return unauthorized();
  if (!repositoryReady()) return setupError();
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) return Response.json({ error: "معرّف المهمة غير صالح." }, { status: 400 });

  try {
    const branch = `render/${id}`;
    const result = await github(`/actions/workflows/render.yml/runs?branch=${encodeURIComponent(branch)}&per_page=1`);
    const run = result.workflow_runs?.[0];
    if (!run) return Response.json({ id, status: "queued", message: "بانتظار بدء GitHub Actions." });

    const status = run.status === "completed"
      ? (run.conclusion === "success" ? "completed" : "failed")
      : (run.status === "in_progress" ? "in_progress" : "queued");
    let artifactId = null;
    if (status === "completed" && run.conclusion === "success") {
      const artifacts = await github(`/actions/runs/${run.id}/artifacts`);
      artifactId = artifacts.artifacts?.find((artifact) => artifact.name === `render-job-${id}` && !artifact.expired)?.id || null;
    }

    const visibleStatus = status === "completed" && !artifactId ? "in_progress" : status;
    return Response.json({
      id,
      status: visibleStatus,
      artifactId,
      runUrl: run.html_url,
      message: artifactId
        ? "اكتمل الرندر وأصبح الفيديو جاهزًا."
        : status === "completed"
          ? "اكتمل الرندر، جارٍ تجهيز ملف التنزيل."
          : undefined,
    });
  } catch (error) {
    console.error("Could not read render job:", error);
    return Response.json({ error: `تعذر جلب حالة الرندر: ${error.message}` }, { status: 502 });
  }
}
