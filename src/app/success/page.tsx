"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface StoredData {
  audit: {
    url: string;
    score: number;
    checks: Record<string, unknown>;
    categories: unknown[];
  };
  recommendations: Array<{ issue: string; recommendation: string; impact: string }> | null;
  savedAt: string;
}

type Status = "loading" | "generating" | "done" | "error" | "no-data";

export default function SuccessPage() {
  const [status, setStatus] = useState<Status>("loading");
  const [stored, setStored] = useState<StoredData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let data: StoredData | null = null;
    try {
      const raw = localStorage.getItem("se0_audit");
      if (raw) data = JSON.parse(raw);
    } catch {}

    if (!data?.audit?.url) {
      setStatus("no-data");
      return;
    }

    setStored(data);
    setStatus("generating");

    fetch("/api/generate-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audit: data.audit,
        recommendations: data.recommendations ?? [],
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error ?? `Server error ${res.status}`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `seo-report-${new Date().toISOString().split("T")[0]}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus("done");
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(msg);
        setStatus("error");
      });
  }, []);

  const tweetText = stored
    ? `Just audited ${stored.audit.url} with @SE0app — scored ${stored.audit.score}/100! 🚀 Get your free SEO report at se0.app #SEO #WebDev`
    : "";

  const linkedInText = stored
    ? `I ran a free SEO audit on ${stored.audit.url} using SE0 and scored ${stored.audit.score}/100. The report covers meta tags, headings, images, mobile, and SSL — with AI-powered fixes. Try it free: se0.app`
    : "";

  return (
    <main className="flex-1 flex flex-col">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <span className="text-xl font-black tracking-tight text-white">
            SE<span className="text-blue-400">0</span>
          </span>
          <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded-full font-bold tracking-wide">
            FREE
          </span>
        </Link>
      </header>

      <section className="flex-1 flex flex-col items-center justify-center px-4 py-20 text-center">
        <div className="max-w-lg w-full mx-auto">

          {/* Loading / generating */}
          {(status === "loading" || status === "generating") && (
            <div className="animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center mx-auto mb-6">
                <span className="text-2xl animate-pulse">📄</span>
              </div>
              <h1 className="text-2xl font-bold text-white mb-2">
                Payment confirmed!
              </h1>
              <p className="text-gray-400 text-sm">
                {status === "loading" ? "Reading your audit data…" : "Generating your PDF report…"}
              </p>
              <div className="mt-6 flex justify-center gap-1.5">
                {[0, 150, 300].map((d) => (
                  <span
                    key={d}
                    className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"
                    style={{ animationDelay: `${d}ms` }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Done */}
          {status === "done" && stored && (
            <div className="animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-green-600/20 border border-green-500/40 flex items-center justify-center mx-auto mb-6">
                <span className="text-2xl">✅</span>
              </div>
              <h1 className="text-2xl font-bold text-white mb-2">
                Your report is downloading!
              </h1>
              <p className="text-gray-400 text-sm mb-10">
                Check your downloads folder for{" "}
                <span className="text-white font-medium">seo-report-{new Date().toISOString().split("T")[0]}.pdf</span>
              </p>

              {/* Score recap */}
              <div className="bg-[#162236] border border-white/10 rounded-2xl px-6 py-5 mb-8 text-left">
                <p className="text-xs text-gray-500 uppercase tracking-widest font-semibold mb-1">Audited site</p>
                <p className="text-white font-semibold text-sm truncate mb-3">{stored.audit.url}</p>
                <div className="flex items-center gap-3">
                  <span className="text-3xl font-black" style={{
                    color: stored.audit.score >= 70 ? "#22c55e" : stored.audit.score >= 40 ? "#f97316" : "#ef4444"
                  }}>
                    {stored.audit.score}
                  </span>
                  <span className="text-gray-500 text-sm">/100 SEO score</span>
                </div>
              </div>

              {/* Social sharing */}
              <div className="bg-[#162236] border border-white/10 rounded-2xl p-6 text-left">
                <p className="text-sm font-semibold text-white mb-1">Share your score</p>
                <p className="text-xs text-gray-500 mb-5">Let your network know you&apos;re serious about SEO.</p>

                <div className="flex flex-col gap-3">
                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 bg-[#1a1a2e] hover:bg-[#1d2a42] border border-white/10 rounded-xl px-4 py-3 transition-colors group"
                  >
                    <span className="text-lg">𝕏</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-xs font-semibold">Share on X / Twitter</p>
                      <p className="text-gray-500 text-xs truncate mt-0.5">{tweetText.slice(0, 70)}…</p>
                    </div>
                    <span className="text-gray-600 group-hover:text-gray-400 text-xs shrink-0">→</span>
                  </a>

                  <a
                    href={`https://www.linkedin.com/shareArticle?mini=true&url=${encodeURIComponent("https://se0.app")}&summary=${encodeURIComponent(linkedInText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 bg-[#1a1a2e] hover:bg-[#1d2a42] border border-white/10 rounded-xl px-4 py-3 transition-colors group"
                  >
                    <span className="text-lg">in</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-xs font-semibold">Share on LinkedIn</p>
                      <p className="text-gray-500 text-xs truncate mt-0.5">{linkedInText.slice(0, 70)}…</p>
                    </div>
                    <span className="text-gray-600 group-hover:text-gray-400 text-xs shrink-0">→</span>
                  </a>
                </div>
              </div>

              <Link
                href="/"
                className="mt-6 inline-block text-sm text-gray-500 hover:text-gray-300 transition-colors"
              >
                ← Audit another site
              </Link>
            </div>
          )}

          {/* Error */}
          {status === "error" && (
            <div className="animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-red-600/20 border border-red-500/40 flex items-center justify-center mx-auto mb-6">
                <span className="text-2xl">⚠️</span>
              </div>
              <h1 className="text-2xl font-bold text-white mb-2">PDF generation failed</h1>
              <p className="text-gray-400 text-sm mb-4">{errorMsg}</p>
              <p className="text-gray-500 text-xs mb-8">
                Your payment was successful. Please contact support if this issue persists.
              </p>
              <Link
                href="/"
                className="inline-block text-sm text-blue-400 hover:text-blue-300 transition-colors"
              >
                ← Back to audit
              </Link>
            </div>
          )}

          {/* No data */}
          {status === "no-data" && (
            <div className="animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-yellow-600/20 border border-yellow-500/40 flex items-center justify-center mx-auto mb-6">
                <span className="text-2xl">🔍</span>
              </div>
              <h1 className="text-2xl font-bold text-white mb-2">No audit data found</h1>
              <p className="text-gray-400 text-sm mb-8">
                Run an audit first, then purchase the report — the data is stored in your browser.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-bold px-6 py-3 rounded-xl text-sm transition-colors"
              >
                Run a free audit
              </Link>
            </div>
          )}

        </div>
      </section>

      <footer className="border-t border-white/10 px-6 py-5 text-center text-xs text-gray-700">
        SE0 &copy; {new Date().getFullYear()} — Instant SEO audits for everyone
      </footer>
    </main>
  );
}
