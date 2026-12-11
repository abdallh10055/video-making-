"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "render-dashboard-password";
const JOBS_KEY = "render-dashboard-jobs";
const LEGACY_JOB_KEY = "render-dashboard-job";

export default function Home() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [file, setFile] = useState(null);
  const [entryPoint, setEntryPoint] = useState("src/index.ts");
  const [compositionId, setCompositionId] = useState("Composition");
  const [jobs, setJobs] = useState([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  useEffect(() => {
    const savedPassword = sessionStorage.getItem(STORAGE_KEY);
    if (savedPassword) {
      setPassword(savedPassword);
      setAuthenticated(true);
    }

    try {
      const savedJobs = localStorage.getItem(JOBS_KEY);
      const legacyJob = localStorage.getItem(LEGACY_JOB_KEY);
      const parsed = savedJobs ? JSON.parse(savedJobs) : legacyJob ? [JSON.parse(legacyJob)] : [];
      setJobs(Array.isArray(parsed) ? parsed : []);
    } catch {
      setJobs([]);
      setError("تعذر قراءة قائمة المهام المحفوظة في هذا المتصفح.");
    }
    setJobsLoaded(true);
  }, []);

  useEffect(() => {
    if (jobsLoaded) localStorage.setItem(JOBS_KEY, JSON.stringify(jobs));
  }, [jobs, jobsLoaded]);

  useEffect(() => {
    if (!authenticated) return undefined;
    let active = true;

    async function refreshJobs() {
      const pending = jobsRef.current.filter((job) => !["completed", "failed"].includes(job.status));
      const updates = await Promise.all(pending.map(async (job) => {
        try {
          const response = await fetch(`/api/jobs/${job.id}`, {
            headers: { Authorization: `Bearer ${password}` },
            cache: "no-store",
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "تعذر تحديث حالة الرندر.");
          return data;
        } catch (requestError) {
          return { id: job.id, pollError: requestError.message };
        }
      }));

      if (!active) return;
      setJobs((current) => current.map((job) => {
        const update = updates.find((item) => item.id === job.id);
        if (!update) return job;
        if (update.pollError) return { ...job, pollError: update.pollError };
        return { ...job, ...update, pollError: "" };
      }));
    }

    refreshJobs();
    const timer = setInterval(refreshJobs, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [authenticated, password]);

  async function signIn(event) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/jobs", {
        method: "GET",
        headers: { Authorization: `Bearer ${password}` },
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "تعذر تسجيل الدخول.");
      }
      sessionStorage.setItem(STORAGE_KEY, password);
      setAuthenticated(true);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!file) return setError("اختر ملف ZIP لمشروع Remotion أولًا.");
    setBusy(true);
    setError("");
    const formData = new FormData();
    formData.append("project", file);
    formData.append("entryPoint", entryPoint.trim());
    formData.append("compositionId", compositionId.trim());
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { Authorization: `Bearer ${password}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر بدء الرندر.");
      setJobs((current) => [{ ...data, fileName: file.name }, ...current]);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(STORAGE_KEY);
    setAuthenticated(false);
    setPassword("");
  }

  function removeJob(id) {
    setJobs((current) => current.filter((job) => job.id !== id));
  }

  const activeCount = jobs.filter((job) => !["completed", "failed"].includes(job.status)).length;

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/">استوديو الرندر <span>Remotion</span></a>
        {authenticated && <button className="quiet-button" onClick={signOut}>تسجيل الخروج</button>}
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="pulse" /> رندر سحابي عبر GitHub Actions</div>
        <h1>من مشروعك إلى <span>فيديو جاهز</span></h1>
        <p>ارفع مشاريعك، تابع كل مهمة وخطوة بوضوح، واعرف سبب الخطأ من لوحة واحدة.</p>
      </section>

      {!authenticated ? (
        <section className="panel login-panel">
          <div className="panel-icon">⌑</div>
          <h2>تسجيل الدخول</h2>
          <p>أدخل كلمة مرور الموقع التي أعددتها في متغير APP_PASSWORD.</p>
          <form onSubmit={signIn} className="login-form">
            <input aria-label="كلمة مرور الموقع" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="كلمة مرور الموقع" />
            <button className="primary-button" type="submit">دخول <span>←</span></button>
          </form>
          {error && <p className="error-message">{error}</p>}
        </section>
      ) : (
        <>
          <div className="workspace">
            <section className="panel upload-panel">
              <div className="section-heading">
                <div><span className="step">01</span><h2>إضافة عملية رندر</h2></div>
                <span className="small-tag">كل عملية مستقلة عن الأخرى</span>
              </div>
              <form onSubmit={submit}>
                <label
                  className={`dropzone ${file ? "has-file" : ""}`}
                  htmlFor="project-file"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const droppedFile = event.dataTransfer.files?.[0];
                    if (droppedFile) setFile(droppedFile);
                  }}
                >
                  <input ref={inputRef} id="project-file" type="file" accept=".zip,application/zip" onChange={(event) => setFile(event.target.files?.[0] || null)} />
                  <span className="upload-icon">{file ? "✓" : "↑"}</span>
                  <strong>{file ? file.name : "اسحب ملف ZIP إلى هنا"}</strong>
                  <span>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · انقر لتغييره` : "أو انقر لاختيار مشروع Remotion من جهازك"}</span>
                </label>
                <label className="field-label" htmlFor="entry-point">مسار ملف الدخول <span>مثال: src/index.ts</span></label>
                <input id="entry-point" className="text-input" value={entryPoint} onChange={(event) => setEntryPoint(event.target.value)} required />
                <label className="field-label" htmlFor="composition-id">معرّف الـComposition <span>مثال: Composition</span></label>
                <input id="composition-id" className="text-input" value={compositionId} onChange={(event) => setCompositionId(event.target.value)} required />
                <button className="primary-button submit-button" type="submit" disabled={busy || !file}>
                  {busy ? <><span className="spinner" /> جارٍ رفع المشروع...</> : <>ابدأ عملية رندر <span>←</span></>}
                </button>
              </form>
              <div className="notice"><span>ⓘ</span><p>يمكنك إضافة مهمة أخرى أثناء عمل المهام السابقة. كل ملف ZIP يشغّل عملية مستقلة، حتى حد GitHub Actions المتاح.</p></div>
            </section>

            <section className="panel overview-panel">
              <div className="section-heading">
                <div><span className="step">02</span><h2>ملخص التشغيل</h2></div>
              </div>
              <div className="summary-grid">
                <Summary label="كل المهام" value={jobs.length} />
                <Summary label="قيد التنفيذ" value={activeCount} active />
                <Summary label="اكتملت" value={jobs.filter((job) => job.status === "completed").length} />
                <Summary label="تحتاج مراجعة" value={jobs.filter((job) => job.status === "failed").length} failed />
              </div>
              <p className="overview-note">تُحدّث الحالات تلقائيًا كل 20 ثانية. تقدم المراحل يوضح خطوات GitHub Actions، وليس نسبة إطارات الفيديو.</p>
              <span className="runtime-note">الحد الأعلى للمهمة الواحدة: 4 ساعات</span>
            </section>
          </div>

          <section className="jobs-section">
            <div className="jobs-heading">
              <div><span className="step">03</span><h2>عمليات الرندر</h2><span className="jobs-count">{jobs.length}</span></div>
              {activeCount > 0 && <span className="live-indicator"><span className="pulse" /> {activeCount} عملية نشطة</span>}
            </div>
            {error && <p className="error-message global-error">{error}</p>}
            {jobs.length === 0 ? (
              <div className="panel empty-state"><span className="empty-icon">▧</span><strong>لا توجد عمليات بعد</strong><p>ارفع مشروع Remotion لتظهر هنا خطواته وحالته.</p></div>
            ) : (
              <div className="jobs-list">
                {jobs.map((job) => <JobCard key={job.id} job={job} password={password} onRemove={removeJob} />)}
              </div>
            )}
          </section>
        </>
      )}
      <footer>التنفيذ على GitHub Actions · تحتفظ Artifacts بالنتائج لمدة 7 أيام</footer>
    </main>
  );
}

function Summary({ label, value, active = false, failed = false }) {
  return <div className={`summary-item ${active ? "is-active" : ""} ${failed ? "is-failed" : ""}`}><strong>{value}</strong><span>{label}</span></div>;
}

function JobCard({ job, password, onRemove }) {
  const done = ["completed", "failed"].includes(job.status);
  const stepCount = job.totalSteps || 0;
  const percent = stepCount ? Math.round((job.completedSteps / stepCount) * 100) : 0;

  async function download() {
    try {
      const response = await fetch(`/api/jobs/${job.id}/download`, {
        headers: { Authorization: `Bearer ${password}` },
      });
      if (!response.ok) throw new Error("تعذر تنزيل ملف النتيجة.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `remotion-${job.id}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      window.alert(downloadError.message);
    }
  }

  return (
    <article className={`job-card job-${job.status}`}>
      <header className="job-card-header">
        <div className="job-title-wrap">
          <span className="job-file-icon">MP4</span>
          <div className="job-title">
            <strong>{job.fileName || "مشروع Remotion"}</strong>
            <span>معرّف المهمة: <code>{job.id}</code></span>
          </div>
        </div>
        <div className="job-header-actions">
          <span className={`status-pill ${job.status}`}>{statusLabel(job.status)}</span>
          <button className="remove-job" type="button" onClick={() => onRemove(job.id)} aria-label="إزالة المهمة من القائمة">×</button>
        </div>
      </header>

      <div className="job-progress">
        <div className="progress-label">
          <strong>{job.currentStep ? `الخطوة الحالية: ${stepLabel(job.currentStep)}` : statusDescription(job.status)}</strong>
          {stepCount > 0 && <span>{job.completedSteps || 0} من {stepCount} خطوة مكتملة</span>}
        </div>
        <div className="progress-track"><span className={done ? (job.status === "completed" ? "done" : "failed") : ""} style={{ width: `${done && job.status === "completed" ? 100 : percent}%` }} /></div>
        {job.status === "in_progress" && <span className="progress-caveat">هذا تقدم مراحل النظام، وليس نسبة اكتمال إطارات الفيديو.</span>}
      </div>

      {job.steps?.length > 0 && (
        <details className="steps-details">
          <summary>عرض خطوات التشغيل ({job.steps.length})</summary>
          <ol className="step-list">
            {job.steps.map((step, index) => (
              <li className={`step-row step-${step.conclusion || step.status}`} key={`${step.name}-${index}`}>
                <span className="step-marker">{step.conclusion === "success" ? "✓" : step.conclusion === "failure" ? "!" : step.status === "in_progress" ? "…" : "·"}</span>
                <span>{stepLabel(step.name)}</span>
                <small>{stepConclusion(step)}</small>
              </li>
            ))}
          </ol>
        </details>
      )}

      {job.pollError && <p className="inline-error">تعذر تحديث حالة المهمة: {job.pollError}</p>}
      {job.status === "failed" && (
        <section className="failure-box">
          <h3>تفاصيل الخطأ</h3>
          <p>فشلت الخطوة: <strong>{stepLabel(job.failedStep || job.failureDetails?.step || "غير محددة")}</strong></p>
          <pre dir="ltr">{job.failureDetails?.summary || "لم تتوفر تفاصيل السجل بعد. افتح سجل GitHub Actions."}</pre>
          {job.runUrl && <a className="text-link" href={job.runUrl} target="_blank" rel="noreferrer">فتح سجل التشغيل الكامل في GitHub ↗</a>}
        </section>
      )}

      <footer className="job-card-footer">
        <span>{job.startedAt ? `بدأت: ${formatDate(job.startedAt)}` : "في انتظار بدء GitHub Actions"}</span>
        {job.status === "completed" && job.artifactId && <button className="primary-button download-button" type="button" onClick={download}>تنزيل الفيديو (ZIP) <span>↓</span></button>}
        {job.runUrl && job.status !== "failed" && <a className="text-link" href={job.runUrl} target="_blank" rel="noreferrer">سجل GitHub Actions ↗</a>}
      </footer>
    </article>
  );
}

function formatDate(value) {
  return new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function stepLabel(name) {
  return ({
    "Set up job": "تهيئة بيئة التشغيل",
    "Checkout uploaded project archive": "تحميل ملفات المشروع",
    "Set up Node.js": "إعداد Node.js",
    "Set up Python": "إعداد Python",
    "Safely extract project": "فك ضغط المشروع والتحقق منه",
    "Install audio tools": "تثبيت أدوات الصوت",
    "Prepare Python assets": "تجهيز الأصول باستخدام Python",
    "Install project dependencies": "تثبيت اعتماديات المشروع",
    "Prepare browser": "تجهيز متصفح الرندر",
    "Render video": "إنشاء الفيديو",
    "Upload rendered video": "رفع ملف الفيديو النهائي",
    "Complete job": "إنهاء المهمة",
  })[name] || name || "خطوة غير محددة";
}

function stepConclusion(step) {
  if (step.conclusion === "success") return "اكتملت";
  if (step.conclusion === "failure") return "فشلت";
  if (step.status === "in_progress") return "قيد التنفيذ";
  if (step.status === "queued") return "في الانتظار";
  if (step.conclusion === "skipped") return "تم تخطيها";
  return step.status === "completed" ? "اكتملت" : "لم تبدأ";
}

function statusLabel(status) {
  return ({ queued: "في الانتظار", in_progress: "قيد التنفيذ", completed: "اكتملت بنجاح", failed: "فشلت" })[status] || "جارٍ التجهيز";
}

function statusDescription(status) {
  return ({ queued: "تم استلام المشروع، وبانتظار عامل GitHub Actions.", in_progress: "يتم تنفيذ المهمة على GitHub Actions.", completed: "اكتمل الرندر وأصبح الفيديو جاهزًا.", failed: "فشل الرندر. تفاصيل الخطأ وسجل الخطوات أدناه." })[status] || "جارٍ البحث عن تشغيل المهمة في GitHub Actions.";
}
