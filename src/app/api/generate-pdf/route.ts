import { existsSync } from "fs";
import { NextRequest, NextResponse } from "next/server";
import Chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

export const dynamic = "force-dynamic";

async function getExecutablePath(): Promise<string> {
  // On Vercel / Lambda, use the bundled headless Chromium
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return Chromium.executablePath();
  }
  // Allow override via env var (e.g. in CI or Docker)
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  // Local macOS / Linux fallback — find a system Chrome
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ];
  const found = candidates.find(existsSync);
  if (found) return found;
  throw new Error(
    "No Chrome found locally. Install Chrome or set the CHROME_PATH env var."
  );
}

interface AuditChecks {
  title: string | null;
  titleExists: boolean;
  titleLength: number;
  titleOk: boolean;
  metaDescription: string | null;
  metaDescriptionExists: boolean;
  metaDescriptionLength: number;
  metaDescriptionOk: boolean;
  h1Exists: boolean;
  h1Count: number;
  h1Ok: boolean;
  h2Count: number;
  totalImages: number;
  imagesWithoutAlt: number;
  imagesWithoutAltOk: boolean;
  hasSSL: boolean;
  wordCount: number;
  internalLinks: number;
  externalLinks: number;
  hasViewport: boolean;
  hasCanonical: boolean;
  hasRobotsMeta: boolean;
}

interface AuditResult {
  url: string;
  score: number;
  checks: AuditChecks;
  categories: Array<{ name: string; icon: string; status: string; description: string }>;
}

interface Recommendation {
  issue: string;
  recommendation: string;
  impact: "high" | "medium" | "low";
}

// ---------------------------------------------------------------------------
// HTML template
// ---------------------------------------------------------------------------

function checkRow(label: string, value: string, status: "pass" | "fail" | "warn"): string {
  const cls = status === "pass" ? "ind-pass" : status === "fail" ? "ind-fail" : "ind-warn";
  const icon = status === "pass" ? "✓" : status === "fail" ? "✗" : "!";
  return `
    <div class="check-item">
      <div class="check-indicator ${cls}">${icon}</div>
      <div>
        <div class="check-label">${label}</div>
        <div class="check-value">${value}</div>
      </div>
    </div>`;
}

function buildHtml(audit: AuditResult, recommendations: Recommendation[]): string {
  const c = audit.checks;
  const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  const scoreColor = audit.score >= 70 ? "#22c55e" : audit.score >= 40 ? "#f97316" : "#ef4444";
  const scoreLabel = audit.score >= 70 ? "Good" : audit.score >= 40 ? "Needs Work" : "Poor";

  const checks = [
    checkRow(
      "Page Title",
      c.titleExists ? `${c.titleLength} chars — ${c.titleOk ? "ideal (30–60)" : c.titleLength < 30 ? "too short" : "too long"}` : "Missing",
      !c.titleExists ? "fail" : c.titleOk ? "pass" : "warn"
    ),
    checkRow(
      "Meta Description",
      c.metaDescriptionExists
        ? `${c.metaDescriptionLength} chars — ${c.metaDescriptionOk ? "ideal (120–160)" : c.metaDescriptionLength < 120 ? "too short" : "too long"}`
        : "Missing",
      !c.metaDescriptionExists ? "fail" : c.metaDescriptionOk ? "pass" : "warn"
    ),
    checkRow(
      "H1 Heading",
      c.h1Count === 0 ? "No H1 found" : c.h1Count === 1 ? "1 H1 (correct)" : `${c.h1Count} H1 tags (should be 1)`,
      c.h1Count === 1 ? "pass" : c.h1Count === 0 ? "fail" : "warn"
    ),
    checkRow("H2 Headings", `${c.h2Count} H2${c.h2Count !== 1 ? "s" : ""} found`, c.h2Count > 0 ? "pass" : "warn"),
    checkRow(
      "Images & Alt Text",
      c.totalImages === 0
        ? "No images on page"
        : c.imagesWithoutAlt === 0
        ? `All ${c.totalImages} images have alt text`
        : `${c.imagesWithoutAlt}/${c.totalImages} images missing alt`,
      c.totalImages === 0 ? "warn" : c.imagesWithoutAlt === 0 ? "pass" : c.imagesWithoutAlt > 2 ? "fail" : "warn"
    ),
    checkRow("HTTPS / SSL", c.hasSSL ? "Enabled" : "Not enabled — migrate to HTTPS", c.hasSSL ? "pass" : "fail"),
    checkRow("Mobile Viewport", c.hasViewport ? "Configured" : "Missing viewport meta tag", c.hasViewport ? "pass" : "fail"),
    checkRow("Canonical URL", c.hasCanonical ? "Present" : "Not set", c.hasCanonical ? "pass" : "warn"),
    checkRow("Robots Meta", c.hasRobotsMeta ? "Present" : "Not set (default: index, follow)", c.hasRobotsMeta ? "pass" : "warn"),
    checkRow(
      "Word Count",
      `${c.wordCount.toLocaleString()} words`,
      c.wordCount >= 300 ? "pass" : c.wordCount >= 150 ? "warn" : "fail"
    ),
    checkRow(
      "Internal Links",
      `${c.internalLinks} internal, ${c.externalLinks} external`,
      c.internalLinks > 0 ? "pass" : "warn"
    ),
  ].join("");

  const recsHtml = recommendations
    .map((r) => {
      const impactClass = r.impact === "high" ? "impact-high" : r.impact === "medium" ? "impact-medium" : "impact-low";
      const itemClass = r.impact === "high" ? "rec-item-high" : r.impact === "medium" ? "rec-item-medium" : "rec-item-low";
      const impactLabel = r.impact === "high" ? "High Impact" : r.impact === "medium" ? "Medium Impact" : "Low Impact";
      return `
        <div class="rec-item ${itemClass}">
          <div class="rec-header">
            <div class="rec-issue">${r.issue}</div>
            <div class="rec-impact ${impactClass}">${impactLabel}</div>
          </div>
          <div class="rec-text">${r.recommendation}</div>
        </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;
  color: #0f172a;
  background: #fff;
  line-height: 1.5;
}
.page { padding: 48px; }
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 24px;
  border-bottom: 3px solid #0ea5e9;
  margin-bottom: 36px;
}
.logo { font-size: 26px; font-weight: 900; letter-spacing: -0.5px; color: #0f172a; }
.logo-accent { color: #0ea5e9; }
.logo-sub { font-size: 13px; font-weight: 500; color: #64748b; margin-left: 6px; }
.report-meta { text-align: right; }
.report-meta .url { font-size: 13px; font-weight: 600; color: #0f172a; word-break: break-all; max-width: 320px; }
.report-meta .dt { font-size: 11px; color: #94a3b8; margin-top: 3px; }
.score-section {
  display: flex;
  align-items: center;
  gap: 40px;
  background: linear-gradient(135deg, #f0f9ff, #e0f2fe);
  border-radius: 16px;
  padding: 32px 40px;
  margin-bottom: 36px;
  border: 1px solid #bae6fd;
}
.score-ring {
  width: 120px;
  height: 120px;
  border-radius: 50%;
  border: 10px solid;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.score-number { font-size: 40px; font-weight: 900; line-height: 1; }
.score-sub { font-size: 11px; color: #64748b; font-weight: 600; margin-top: 2px; }
.score-info h2 { font-size: 22px; font-weight: 700; margin-bottom: 6px; }
.score-info p { font-size: 13px; color: #475569; max-width: 360px; }
.score-badge {
  display: inline-block;
  margin-top: 12px;
  padding: 4px 14px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 700;
}
.section-header {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 2px solid #e2e8f0;
}
.checks-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 36px;
}
.check-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}
.check-indicator {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  color: white;
  margin-top: 1px;
}
.ind-pass { background: #22c55e; }
.ind-fail { background: #ef4444; }
.ind-warn { background: #f97316; }
.check-label { font-size: 12px; font-weight: 600; color: #1e293b; }
.check-value { font-size: 11px; color: #64748b; margin-top: 2px; }
.rec-list { display: flex; flex-direction: column; gap: 12px; margin-bottom: 36px; }
.rec-item {
  padding: 14px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  border-left: 4px solid;
  background: #fafafa;
}
.rec-item-high { border-left-color: #ef4444; }
.rec-item-medium { border-left-color: #f97316; }
.rec-item-low { border-left-color: #3b82f6; }
.rec-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.rec-issue { font-size: 10px; font-weight: 700; color: #dc2626; text-transform: uppercase; letter-spacing: 0.5px; }
.rec-impact { font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 9999px; }
.impact-high { background: #fee2e2; color: #991b1b; }
.impact-medium { background: #ffedd5; color: #9a3412; }
.impact-low { background: #dbeafe; color: #1e40af; }
.rec-text { font-size: 12px; color: #374151; line-height: 1.6; }
.footer {
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.footer-brand { font-size: 11px; color: #94a3b8; }
.footer-brand strong { color: #475569; }
.footer-date { font-size: 11px; color: #cbd5e1; }
</style>
</head>
<body>
<div class="page">

  <header class="header">
    <div class="logo">SE<span class="logo-accent">0</span><span class="logo-sub">SEO Report</span></div>
    <div class="report-meta">
      <div class="url">${audit.url}</div>
      <div class="dt">Generated ${date}</div>
    </div>
  </header>

  <div class="score-section">
    <div class="score-ring" style="border-color:${scoreColor}">
      <div class="score-number" style="color:${scoreColor}">${audit.score}</div>
      <div class="score-sub">/100</div>
    </div>
    <div class="score-info">
      <h2>Overall SEO Score</h2>
      <p>Analyzed across ${11} key SEO signals covering on-page optimization, technical health, content, and link structure.</p>
      <div class="score-badge" style="background:${scoreColor}22;color:${scoreColor}">${scoreLabel}</div>
    </div>
  </div>

  <div class="section-header">Detailed Checks</div>
  <div class="checks-grid">${checks}</div>

  ${
    recommendations.length > 0
      ? `<div class="section-header">AI Recommendations</div>
  <div class="rec-list">${recsHtml}</div>`
      : ""
  }

  <div class="footer">
    <div class="footer-brand">Generated by <strong>SE0</strong> — Free instant SEO audits</div>
    <div class="footer-date">${date}</div>
  </div>

</div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function POST(req: NextRequest) {
  let body: { audit?: unknown; recommendations?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const audit = body.audit as AuditResult;
  const recommendations = (body.recommendations as Recommendation[]) ?? [];

  if (!audit?.url || typeof audit.score !== "number") {
    return NextResponse.json({ error: 'Missing or invalid "audit" field.' }, { status: 400 });
  }

  const html = buildHtml(audit, recommendations);

  let browser;
  try {
    const isServerless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    browser = await puppeteer.launch({
      args: isServerless
        ? Chromium.args
        : ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu"],
      executablePath: await getExecutablePath(),
      headless: true,
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    await browser.close();

    const filename = `seo-report-${new Date().toISOString().split("T")[0]}.pdf`;
    return new NextResponse(Buffer.from(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    if (browser) await browser.close().catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `PDF generation failed: ${msg.slice(0, 200)}` },
      { status: 500 }
    );
  }
}
