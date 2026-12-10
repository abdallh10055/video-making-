"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "render-dashboard-password";
const JOB_KEY = "render-dashboard-job";

export default function Home() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [file, setFile] = useState(null);
  const [entryPoint, setEntryPoint] = useState("src/index.ts");
  const [compositionId, setCompositionId] = useState("Composition");
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    const savedPassword = sessionStorage.getItem(STORAGE_KEY);
    if (savedPassword) {
      setPassword(savedPassword);
      setAuthenticated(true);
    }
    const savedJob = localStorage.getItem(JOB_KEY);
    if (savedJob) setJob(JSON.parse(savedJob));
  }, []);

  useEffect(() => {
    if (!authenticated || !job?.id || ["completed", "failed"].includes(job.status)) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/jobs/${job.id}`, {
          headers: { Authorization: `Bearer ${password}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحديث حالة الرندر.");
        if (active) updateJob(data);
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    };
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [authenticated, job?.id, job?.status, password]);

  function updateJob(nextJob) {
    setJob(nextJob);
    localStorage.setItem(JOB_KEY, JSON.stringify(nextJob));
  }

  async function signIn(event) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/jobs", {
      method: "GET",
      headers: { Authorization: `Bearer ${password}` },
    });
    if (!response.ok) {
      const data = await response.json();
      setError(data.error || "تعذر تسجيل الدخول.");
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, password);
    setAuthenticated(true);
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
      updateJob(data);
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

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/">استوديو الرندر <span>Remotion</span></a>
        {authenticated && <button className="quiet-button" onClick={signOut}>تسجيل الخروج</button>}
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="pulse" /> رندر سحابي عبر GitHub Actions</div>
        <h1>من مشروعك إلى <span>فيديو جاهز</span></h1>
        <p>ارفع مشروع Remotion مضغوطًا، تابع تقدم الرندر، ثم نزّل الفيديو من صفحة النتائج.</p>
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
        <div className="workspace">
          <section className="panel upload-panel">
            <div className="section-heading">
              <div><span className="step">01</span><h2>ارفع مشروعك</h2></div>
              <span className="small-tag">ZIP فقط · حتى 40 MB · مهلة الرندر 4 ساعات</span>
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
                {busy ? <><span className="spinner" /> جارٍ رفع المشروع...</> : <>ابدأ الرندر <span>←</span></>}
              </button>
            </form>
            <div className="notice"><span>ⓘ</span><p>يجب أن يحتوي ZIP على <code>package.json</code> ومشروع Remotion صالح. لا ترفع أسرارًا أو مفاتيح API داخل ملفات المشروع.</p></div>
          </section>

          <section className="panel result-panel">
            <div className="section-heading">
              <div><span className="step">02</span><h2>نتيجة الرندر</h2></div>
              {job && <span className={`status-pill ${job.status}`}>{statusLabel(job.status)}</span>}
            </div>
            {!job ? (
              <div className="empty-state"><span className="empty-icon">▧</span><strong>لا يوجد رندر بعد</strong><p>بعد رفع المشروع ستظهر حالته ورابط التنزيل هنا.</p></div>
            ) : (
              <div className="job-card">
                <div className="job-info">
                  <span className="job-file-icon">MP4</span>
                  <div><strong>نتيجة الرندر</strong><span>المهمة {job.id.slice(0, 8)}</span></div>
                </div>
                <div className="progress-track"><span className={job.status === "completed" ? "done" : ""} /></div>
                <p className="job-description">{job.message || statusDescription(job.status)}</p>
                {job.status === "completed" && job.artifactId && (
                  <a className="primary-button download-button" href={`/api/jobs/${job.id}/download`} onClick={(event) => {
                    event.preventDefault();
                    fetch(`/api/jobs/${job.id}/download`, { headers: { Authorization: `Bearer ${password}` } })
                      .then(async (response) => {
                        if (!response.ok) throw new Error("تعذر تنزيل ملف النتيجة.");
                        const blob = await response.blob();
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = `remotion-${job.id}.zip`;
                        link.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      })
                      .catch((downloadError) => setError(downloadError.message));
                  }}>تنزيل الفيديو (ZIP) <span>↓</span></a>
                )}
                {job.status === "failed" && job.runUrl && <a className="text-link" href={job.runUrl} target="_blank" rel="noreferrer">عرض تفاصيل الخطأ في GitHub Actions ↗</a>}
                {job.runUrl && <a className="text-link secondary-link" href={job.runUrl} target="_blank" rel="noreferrer">فتح سجل الرندر ↗</a>}
              </div>
            )}
          </section>
          {error && <p className="error-message workspace-error">{error}</p>}
        </div>
      )}
      <footer>تُنفّذ المهام على GitHub Actions · ملفات الرندر تحفظ مؤقتًا كـ Artifacts</footer>
    </main>
  );
}

function statusLabel(status) {
  return ({ queued: "في الانتظار", in_progress: "جارٍ الرندر", completed: "جاهز للتنزيل", failed: "فشل الرندر" })[status] || "جارٍ التجهيز";
}

function statusDescription(status) {
  return ({ queued: "تم استلام المشروع، وسيبدأ الرندر قريبًا.", in_progress: "يتم الآن تجهيز المشروع وإنشاء الفيديو.", failed: "تعذر إنشاء الفيديو. افتح سجل GitHub Actions لمعرفة التفاصيل." })[status] || "جارٍ البحث عن تشغيل المهمة في GitHub Actions.";
}
