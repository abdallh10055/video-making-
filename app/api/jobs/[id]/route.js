import { strFromU8, unzipSync } from "fflate";
import { isAuthorized, unauthorized } from "../../../../lib/auth.js";
import { github, repositoryReady, setupError } from "../../../../lib/github.js";

export const dynamic = "force-dynamic";

async function getFailureDetails(jobId, failedStep) {
  const apiUrl = `https://api.github.com/repos/${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}/actions/jobs/${jobId}/logs`;
  const response = await fetch(apiUrl, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    redirect: "manual",
    cache: "no-store",
  });

  let logsResponse = response;
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location || new URL(location).protocol !== "https:") {
      throw new Error("رابط سجل GitHub غير صالح.");
    }
    logsResponse = await fetch(location, { cache: "no-store" });
  }
  if (!logsResponse.ok) throw new Error(`تعذر تحميل سجل الخطأ (${logsResponse.status}).`);

  const contentLength = Number(logsResponse.headers.get("content-length") || 0);
  if (contentLength > 20 * 1024 * 1024) {
    return { step: failedStep, summary: "ملف سجل التشغيل أكبر من الحد المسموح للعرض هنا.", logUrl: null };
  }

  const contents = new Uint8Array(await logsResponse.arrayBuffer());
  if (contents.byteLength > 20 * 1024 * 1024) {
    return { step: failedStep, summary: "ملف سجل التشغيل أكبر من الحد المسموح للعرض هنا.", logUrl: null };
  }

  const isZip = contents[0] === 0x50 && contents[1] === 0x4b;
  const textFiles = isZip
    ? Object.entries(unzipSync(contents)).filter(([name]) => name.endsWith(".txt"))
    : [["سجل المهمة", contents]];
  const ansiPattern = /\u001b\[[0-?]*[ -/]*[@-~]/g;
  const errorPattern = /##\[error\]|(?:^|\s)(?:error|fatal|exception|traceback|syntaxerror|typeerror|referenceerror|modulenotfounderror|enoent|eacces|failed|not found|exit code)\b/i;
  const snippets = [];

  for (const [fileName, bytes] of textFiles) {
    const lines = strFromU8(bytes).replace(ansiPattern, "").split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      if (!errorPattern.test(lines[index])) continue;
      const start = Math.max(0, index - 2);
      const end = Math.min(lines.length, index + 4);
      snippets.push(`${fileName}\n${lines.slice(start, end).join("\n")}`);
      index = end - 1;
      if (snippets.length >= 8) break;
    }
    if (snippets.length >= 8) break;
  }

  return {
    step: failedStep,
    summary: snippets.length
      ? snippets.join("\n\n---\n\n").slice(0, 10000)
      : "لم يعثر GitHub على سطور خطأ واضحة في السجل. افتح سجل التشغيل الكامل لمعرفة التفاصيل.",
  };
}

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
    const jobsResult = await github(`/actions/runs/${run.id}/jobs?per_page=100`);
    const workflowJob = jobsResult.jobs?.find((job) => job.name === "render") || jobsResult.jobs?.[0];
    const steps = (workflowJob?.steps || []).map((step) => ({
      name: step.name,
      status: step.status,
      conclusion: step.conclusion,
      startedAt: step.started_at,
      completedAt: step.completed_at,
    }));
    const completedSteps = steps.filter((step) => step.conclusion === "success").length;
    const currentStep = steps.find((step) => step.status === "in_progress")?.name || null;
    const failedStep = steps.find((step) => step.conclusion === "failure")?.name || null;
    let artifactId = null;
    if (status === "completed" && run.conclusion === "success") {
      const artifacts = await github(`/actions/runs/${run.id}/artifacts`);
      artifactId = artifacts.artifacts?.find((artifact) => artifact.name === `render-job-${id}` && !artifact.expired)?.id || null;
    }

    const visibleStatus = status === "completed" && !artifactId ? "in_progress" : status;
    let failureDetails = null;
    if (status === "failed" && workflowJob?.id) {
      try {
        failureDetails = await getFailureDetails(workflowJob.id, failedStep || "خطوة غير محددة");
      } catch (error) {
        console.error("Could not retrieve render failure logs:", error);
        failureDetails = {
          step: failedStep || "خطوة غير محددة",
          summary: `تعذر تحميل تفاصيل الخطأ تلقائيًا: ${error.message}`,
        };
      }
    }

    return Response.json({
      id,
      status: visibleStatus,
      artifactId,
      runUrl: run.html_url,
      startedAt: run.run_started_at,
      updatedAt: run.updated_at,
      currentStep,
      completedSteps,
      totalSteps: steps.length,
      steps,
      failedStep,
      failureDetails,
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
