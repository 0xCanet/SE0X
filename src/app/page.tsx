"use client";

import { useState, useRef, useEffect } from "react";

type CategoryStatus = "pass" | "warning" | "fail";
type ImpactLevel = "high" | "medium" | "low";

interface AuditCategory {
  name: string;
  status: CategoryStatus;
  description: string;
  icon: string;
}

interface AuditResult {
  score: number;
  url: string;
  categories: AuditCategory[];
  checks: Record<string, unknown>;
}

interface Recommendation {
  issue: string;
  recommendation: string;
  impact: ImpactLevel;
}

const STATUS_CONFIG = {
  pass: {
    label: "Pass",
    bg: "bg-green-900/30",
    border: "border-green-700/50",
    badge: "bg-green-800 text-green-200",
  },
  warning: {
    label: "Warning",
    bg: "bg-yellow-900/30",
    border: "border-yellow-700/50",
    badge: "bg-yellow-800 text-yellow-200",
  },
  fail: {
    label: "Fail",
    bg: "bg-red-900/30",
    border: "border-red-700/50",
    badge: "bg-red-800 text-red-200",
  },
};

function ScoreRing({ score }: { score: number }) {
  const color = score >= 70 ? "#22c55e" : score >= 40 ? "#f97316" : "#ef4444";
  const label = score >= 70 ? "Good" : score >= 40 ? "Needs Work" : "Poor";
  const circumference = 2 * Math.PI * 54;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-44 h-44 animate-score-pop">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="54" fill="none" stroke="#1e3a5f" strokeWidth="10" />
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 1.2s ease-out" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-black" style={{ color }}>
            {score}
          </span>
          <span className="text-xs text-gray-400 font-medium">/100</span>
        </div>
      </div>
      <span
        className="text-sm font-semibold px-4 py-1 rounded-full"
        style={{ backgroundColor: color + "22", color }}
      >
        {label}
      </span>
    </div>
  );
}

const IMPACT_CONFIG: Record<ImpactLevel, { label: string; badge: string }> = {
  high:   { label: "High Impact",   badge: "bg-red-800 text-red-200" },
  medium: { label: "Medium Impact", badge: "bg-orange-800 text-orange-200" },
  low:    { label: "Low Impact",    badge: "bg-blue-800 text-blue-200" },
};

function RecommendationCard({ rec, delay }: { rec: Recommendation; delay: number }) {
  const impact = IMPACT_CONFIG[rec.impact] ?? IMPACT_CONFIG.low;
  return (
    <div
      className="rounded-xl border border-white/10 bg-[#162236] p-5 flex flex-col gap-3 animate-fade-in"
      style={{ animationDelay: `${delay}ms`, animationFillMode: "both" }}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-red-400 text-xs font-bold uppercase tracking-wide leading-tight">
          {rec.issue}
        </span>
        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${impact.badge}`}>
          {impact.label}
        </span>
      </div>
      <p className="text-gray-200 text-sm leading-relaxed">{rec.recommendation}</p>
    </div>
  );
}

function CategoryCard({ cat, delay }: { cat: AuditCategory; delay: number }) {
  const cfg = STATUS_CONFIG[cat.status];
  return (
    <div
      className={`rounded-xl border p-5 flex flex-col gap-3 ${cfg.bg} ${cfg.border} animate-fade-in`}
      style={{ animationDelay: `${delay}ms`, animationFillMode: "both" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">{cat.icon}</span>
          <span className="font-semibold text-white text-sm">{cat.name}</span>
        </div>
        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${cfg.badge}`}>
          {cfg.label}
        </span>
      </div>
      <p className="text-gray-300 text-sm leading-relaxed">{cat.description}</p>
    </div>
  );
}

const LOADING_STEPS = [
  "Fetching page",
  "Parsing HTML",
  "Checking SSL",
  "Analyzing speed",
  "Checking mobile",
  "Computing score",
];

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[] | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Persist audit + recommendations to localStorage so /success can read them
  useEffect(() => {
    if (!result) return;
    try {
      localStorage.setItem(
        "se0_audit",
        JSON.stringify({ audit: result, recommendations: recommendations ?? null, savedAt: new Date().toISOString() })
      );
    } catch {}
  }, [result, recommendations]);

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setResult(null);
    setError(null);
    setProgress(0);
    setRecommendations(null);

    const progressSteps = [15, 35, 55, 72, 86, 93];
    let stepIdx = 0;
    const interval = setInterval(() => {
      if (stepIdx < progressSteps.length) {
        setProgress(progressSteps[stepIdx++]);
      }
    }, 800);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await res.json();
      clearInterval(interval);
      setProgress(100);

      await new Promise((r) => setTimeout(r, 400));
      setLoading(false);

      if (!res.ok || data.error) {
        setError(data.error || "Something went wrong. Please try again.");
      } else {
        setResult(data);
        setTimeout(
          () => resultsRef.current?.scrollIntoView({ behavior: "smooth" }),
          150
        );
        // Fetch AI recommendations in background
        setRecsLoading(true);
        fetch("/api/recommendations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audit: data }),
        })
          .then((r) => r.json())
          .then((rData) => {
            if (rData.recommendations) {
              setRecommendations(rData.recommendations);
            }
          })
          .catch(() => {/* silently ignore recommendation errors */})
          .finally(() => setRecsLoading(false));
      }
    } catch {
      clearInterval(interval);
      setLoading(false);
      setError("Network error — please check the URL and try again.");
    }
  }

  return (
    <main className="flex-1 flex flex-col">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xl font-black tracking-tight text-white">
            SE<span className="text-blue-400">0</span>
          </span>
          <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded-full font-bold tracking-wide">
            FREE
          </span>
        </div>
        <span className="text-xs text-gray-500 hidden sm:block">
          No signup required
        </span>
      </header>

      {/* Hero */}
      <section className="flex flex-col items-center px-4 pt-20 pb-16 text-center">
        <div className="max-w-2xl w-full mx-auto">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 bg-blue-600/15 border border-blue-500/25 rounded-full px-4 py-1.5 mb-8">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <span className="text-xs text-blue-300 font-medium">
              Instant analysis · No account needed
            </span>
          </div>

          {/* Title */}
          <h1 className="text-5xl sm:text-6xl font-black tracking-tight mb-3">
            SE<span className="text-blue-400">0</span>
          </h1>
          <p className="text-2xl sm:text-3xl font-bold text-gray-100 mb-3">
            Free SEO Audit in 60 seconds
          </p>
          <p className="text-gray-400 text-base mb-12 max-w-lg mx-auto">
            Uncover what&apos;s hurting your rankings. Get instant insights on
            speed, meta tags, structure, images, mobile, and security.
          </p>

          {/* Form */}
          <form
            onSubmit={handleAnalyze}
            className="flex flex-col sm:flex-row gap-3 w-full max-w-xl mx-auto"
          >
            <input
              type="url"
              placeholder="https://yourwebsite.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
              disabled={loading}
              className="flex-1 bg-[#162236] border border-white/15 rounded-xl px-4 py-4 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 disabled:opacity-50 transition"
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold px-7 py-4 rounded-xl text-sm transition-all duration-200 whitespace-nowrap shadow-lg shadow-blue-900/50 hover:shadow-blue-800/60 hover:-translate-y-0.5"
            >
              {loading ? "Analyzing…" : "Analyze my site"}
            </button>
          </form>

          {/* Loading state */}
          {loading && (
            <div className="mt-10 max-w-xl mx-auto animate-fade-in">
              <div className="flex justify-between text-xs text-gray-400 mb-2.5">
                <span>Running SEO checks…</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div className="w-full bg-[#162236] rounded-full h-2.5 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-700 via-blue-500 to-blue-400 rounded-full transition-all duration-700 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-y-2 gap-x-4 text-xs text-left">
                {LOADING_STEPS.map((step, i) => {
                  const active = progress > i * 16;
                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-2 transition-colors duration-500 ${active ? "text-blue-400" : "text-gray-600"}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors duration-500 ${active ? "bg-blue-400" : "bg-gray-700"}`}
                      />
                      {step}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mt-6 max-w-xl mx-auto bg-red-900/25 border border-red-700/40 rounded-xl px-4 py-3.5 text-red-300 text-sm animate-fade-in text-left">
              <span className="font-semibold">Error: </span>
              {error}
            </div>
          )}
        </div>
      </section>

      {/* Results */}
      {result && (
        <section
          ref={resultsRef}
          className="px-4 pb-24 max-w-4xl mx-auto w-full"
        >
          <div className="border-t border-white/10 pt-14">
            {/* Score */}
            <div className="text-center mb-12">
              <p className="text-xs text-gray-500 uppercase tracking-widest font-semibold mb-1">
                SEO Score
              </p>
              <p className="text-xs text-gray-600 mb-8 truncate">{result.url}</p>
              <div className="flex justify-center">
                <ScoreRing score={result.score} />
              </div>
            </div>

            {/* AI Recommendations */}
            {(recsLoading || recommendations) && (
              <div className="mb-12">
                <p className="text-xs text-gray-500 uppercase tracking-widest font-semibold mb-4 text-center">
                  AI Recommendations
                </p>
                {recsLoading && !recommendations && (
                  <div className="flex items-center justify-center gap-2 text-gray-500 text-sm py-6">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                    Generating recommendations…
                  </div>
                )}
                {recommendations && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {recommendations.map((rec, i) => (
                      <RecommendationCard key={i} rec={rec} delay={i * 100} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-12">
              {result.categories.map((cat, i) => (
                <CategoryCard key={cat.name} cat={cat} delay={i * 80} />
              ))}
            </div>

            {/* PDF CTA */}
            <div className="bg-gradient-to-br from-[#162236] to-[#0d1b2a] border border-white/10 rounded-2xl p-10 text-center">
              <div className="inline-flex items-center gap-1.5 bg-green-900/40 border border-green-700/40 rounded-full px-3 py-1 mb-4">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                <span className="text-xs text-green-300 font-medium">
                  20-page detailed report
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white mb-3">
                Get your full SEO report
              </h2>
              <p className="text-gray-400 text-sm mb-8 max-w-sm mx-auto leading-relaxed">
                Prioritized fixes, keyword gaps, competitor benchmarks, and a
                90-day action plan — all in one PDF.
              </p>
              <a
                href={process.env.NEXT_PUBLIC_GUMROAD_URL ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 bg-green-600 hover:bg-green-500 text-white font-bold px-8 py-4 rounded-xl text-base transition-all duration-200 shadow-lg shadow-green-900/50 hover:shadow-green-800/60 hover:-translate-y-0.5"
              >
                <span>📄</span>
                Download Full PDF Report — $19
              </a>
              <p className="mt-4 text-xs text-gray-600">
                Instant download · 30-day money-back guarantee
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-t border-white/10 px-6 py-5 text-center text-xs text-gray-700">
        SE0 &copy; {new Date().getFullYear()} — Instant SEO audits for everyone
      </footer>
    </main>
  );
}
