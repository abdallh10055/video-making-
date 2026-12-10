import { isAuthorized, unauthorized } from "../../../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../../../lib/github.js";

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
    if (!run || run.status !== "completed" || run.conclusion !== "success") {
      return Response.json({ error: "ملف الرندر غير جاهز للتنزيل." }, { status: 409 });
    }
    const artifacts = await github(`/actions/runs/${run.id}/artifacts`);
    const artifact = artifacts.artifacts?.find((item) => item.name === `render-job-${id}` && !item.expired);
    if (!artifact) return Response.json({ error: "انتهت صلاحية ملف الرندر أو لم يعد موجودًا." }, { status: 404 });

    const apiResponse = await fetch(`https://api.github.com/repos/${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}/actions/artifacts/${artifact.id}/zip`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "manual",
    });
    let downloadResponse = apiResponse;
    if (apiResponse.status >= 300 && apiResponse.status < 400) {
      const location = apiResponse.headers.get("location");
      if (!location || new URL(location).protocol !== "https:") {
        return Response.json({ error: "رابط تنزيل النتيجة غير صالح." }, { status: 502 });
      }
      downloadResponse = await fetch(location, { redirect: "follow" });
    }
    if (!downloadResponse.ok || !downloadResponse.body) {
      return Response.json({ error: "تعذر تنزيل ملف الرندر من GitHub." }, { status: 502 });
    }
    return new Response(downloadResponse.body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="remotion-${id}.zip"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Could not download render artifact:", error);
    return Response.json({ error: `تعذر تنزيل النتيجة: ${error.message}` }, { status: 502 });
  }
}
