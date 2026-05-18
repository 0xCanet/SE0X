import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AuditChecks {
  // Title
  title: string | null;
  titleExists: boolean;
  titleLength: number;
  titleOk: boolean; // 30–60 chars

  // Meta description
  metaDescription: string | null;
  metaDescriptionExists: boolean;
  metaDescriptionLength: number;
  metaDescriptionOk: boolean; // 120–160 chars

  // Headings
  h1Exists: boolean;
  h1Count: number;
  h1Ok: boolean; // exactly 1
  h2Count: number;

  // Images
  totalImages: number;
  imagesWithoutAlt: number;
  imagesWithoutAltOk: boolean; // 0 missing

  // Security
  hasSSL: boolean;

  // Content
  wordCount: number;

  // Links
  internalLinks: number;
  externalLinks: number;

  // Meta signals
  hasViewport: boolean;
  hasCanonical: boolean;
  hasRobotsMeta: boolean;
}

interface AuditResult {
  url: string;
  score: number;
  checks: AuditChecks;
  // Legacy card format kept for UI compatibility
  categories: Array<{
    name: string;
    icon: string;
    status: "pass" | "warning" | "fail";
    description: string;
  }>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: corsHeaders() });
}

function errorResponse(message: string, status: number) {
  return json({ error: message }, status);
}

// ---------------------------------------------------------------------------
// OPTIONS – preflight
// ---------------------------------------------------------------------------

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

// ---------------------------------------------------------------------------
// POST /api/audit
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  // ── Parse body ────────────────────────────────────────────────────────────
  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Invalid JSON body.", 400);
  }

  const rawUrl = body.url;
  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) {
    return errorResponse('Missing required field "url".', 400);
  }

  // ── Validate URL ──────────────────────────────────────────────────────────
  const targetUrl = normalizeUrl(rawUrl);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return errorResponse(
      "Invalid URL. Please enter a full URL like https://example.com",
      422
    );
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    return errorResponse("Only HTTP and HTTPS URLs are supported.", 422);
  }

  // ── SSL (known before fetch) ──────────────────────────────────────────────
  const hasSSL = parsedUrl.protocol === "https:";

  // ── Fetch page ────────────────────────────────────────────────────────────
  let html: string;
  let finalUrl: string = targetUrl;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    const response = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; SE0Bot/1.0; +https://se0.app)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    clearTimeout(timer);

    finalUrl = response.url || targetUrl;

    if (response.status >= 400) {
      return errorResponse(
        `The site returned HTTP ${response.status}. Make sure the URL is correct and publicly accessible.`,
        422
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      return errorResponse(
        "The URL did not return an HTML page (got: " + contentType.split(";")[0].trim() + ").",
        422
      );
    }

    html = await response.text();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("abort") || msg.includes("signal")) {
      return errorResponse(
        "The site took too long to respond (>15 s). Try again or check the URL.",
        408
      );
    }
    return errorResponse(
      `Could not reach the site. Make sure it's publicly accessible. (${msg.slice(0, 120)})`,
      502
    );
  }

  // ── Parse HTML ────────────────────────────────────────────────────────────
  const $ = cheerio.load(html);

  // Title
  const titleText = $("title").first().text().trim() || null;
  const titleLength = titleText?.length ?? 0;
  const titleOk = titleLength >= 30 && titleLength <= 60;

  // Meta description
  const metaDescText =
    $('meta[name="description"]').attr("content")?.trim() || null;
  const metaDescLength = metaDescText?.length ?? 0;
  const metaDescriptionOk = metaDescLength >= 120 && metaDescLength <= 160;

  // Headings
  const h1Count = $("h1").length;
  const h2Count = $("h2").length;

  // Images
  const allImgs = $("img").toArray();
  const totalImages = allImgs.length;
  // An img is "without alt" if the alt attribute is absent (not just empty —
  // empty alt="" is valid for decorative images per HTML spec).
  const imagesWithoutAlt = allImgs.filter(
    (el) => $(el).attr("alt") === undefined
  ).length;

  // Word count — body text, strip scripts/styles first
  $("script, style, noscript, svg").remove();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const wordCount = bodyText ? bodyText.split(" ").filter(Boolean).length : 0;

  // Links
  const pageHost = parsedUrl.hostname;
  let internalLinks = 0;
  let externalLinks = 0;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    if (href.startsWith("/") || href.startsWith("./") || href.startsWith("../")) {
      internalLinks++;
    } else {
      try {
        const linkHost = new URL(href).hostname;
        if (linkHost === pageHost || linkHost.endsWith(`.${pageHost}`)) {
          internalLinks++;
        } else {
          externalLinks++;
        }
      } catch {
        internalLinks++; // treat unparseable relative-ish URLs as internal
      }
    }
  });

  // Mobile / viewport
  const viewportContent = $('meta[name="viewport"]').attr("content") ?? "";
  const hasViewport = Boolean(viewportContent);

  // Canonical
  const hasCanonical = $('link[rel="canonical"]').length > 0;

  // Robots meta
  const hasRobotsMeta = $('meta[name="robots"]').length > 0;

  // ── Build checks object ───────────────────────────────────────────────────
  const checks: AuditChecks = {
    title: titleText,
    titleExists: titleText !== null,
    titleLength,
    titleOk,

    metaDescription: metaDescText,
    metaDescriptionExists: metaDescText !== null,
    metaDescriptionLength: metaDescLength,
    metaDescriptionOk,

    h1Exists: h1Count > 0,
    h1Count,
    h1Ok: h1Count === 1,
    h2Count,

    totalImages,
    imagesWithoutAlt,
    imagesWithoutAltOk: imagesWithoutAlt === 0,

    hasSSL,

    wordCount,

    internalLinks,
    externalLinks,

    hasViewport,
    hasCanonical,
    hasRobotsMeta,
  };

  // ── Score (max 100) ───────────────────────────────────────────────────────
  let score = 0;
  if (checks.titleOk)              score += 15;
  if (checks.metaDescriptionOk)    score += 15;
  if (checks.h1Ok)                 score += 15;
  if (checks.imagesWithoutAltOk)   score += 15;
  if (checks.hasSSL)               score += 20;
  if (checks.hasViewport)          score += 10;
  if (checks.hasCanonical)         score += 10;

  // ── Legacy category cards (keeps existing UI working) ─────────────────────
  type CardStatus = "pass" | "warning" | "fail";

  function titleCard() {
    if (!checks.titleExists) return { status: "fail" as CardStatus, description: "No <title> tag found — critical for SEO and click-through rate." };
    if (checks.titleOk)       return { status: "pass" as CardStatus, description: `Title is ${titleLength} chars — within the ideal 30–60 char range.` };
    if (titleLength < 30)     return { status: "warning" as CardStatus, description: `Title is too short (${titleLength} chars). Aim for 30–60 chars to maximize SERP real estate.` };
    return { status: "warning" as CardStatus, description: `Title is too long (${titleLength} chars). Google truncates titles over 60 chars in search results.` };
  }

  function metaCard() {
    if (!checks.metaDescriptionExists) return { status: "fail" as CardStatus, description: "No meta description found. Google may auto-generate one — often poorly." };
    if (checks.metaDescriptionOk)      return { status: "pass" as CardStatus, description: `Meta description is ${metaDescLength} chars — within the ideal 120–160 char range.` };
    if (metaDescLength < 120)          return { status: "warning" as CardStatus, description: `Meta description is too short (${metaDescLength} chars). Aim for 120–160 chars for best CTR.` };
    return { status: "warning" as CardStatus, description: `Meta description is too long (${metaDescLength} chars). It will be truncated in search results at ~160 chars.` };
  }

  function headingCard(): { status: CardStatus; description: string } {
    if (h1Count === 0)  return { status: "fail",    description: "No H1 found — every page needs exactly one H1 as its primary keyword signal." };
    if (h1Count === 1)  return { status: "pass",    description: `1 H1 and ${h2Count} H2${h2Count !== 1 ? "s" : ""} found. Heading hierarchy looks good.` };
    return               { status: "warning", description: `${h1Count} H1 tags found — use exactly one per page to avoid diluting your keyword signal.` };
  }

  function imageCard(): { status: CardStatus; description: string } {
    if (totalImages === 0)           return { status: "warning", description: "No images found on the page." };
    if (imagesWithoutAlt === 0)      return { status: "pass",    description: `All ${totalImages} image${totalImages !== 1 ? "s" : ""} have alt text. Great for accessibility and image search.` };
    if (imagesWithoutAlt <= 2)       return { status: "warning", description: `${imagesWithoutAlt} of ${totalImages} images are missing alt attributes.` };
    return                            { status: "fail",    description: `${imagesWithoutAlt} of ${totalImages} images have no alt text — hurts accessibility and image search rankings.` };
  }

  function mobileCard(): { status: CardStatus; description: string } {
    if (!hasViewport)                               return { status: "fail",    description: "No viewport meta tag — Google's mobile-first indexing will penalize this page." };
    if (viewportContent.includes("width=device-width")) return { status: "pass", description: "Viewport correctly configured for mobile-first indexing." };
    return                                           { status: "warning", description: `Viewport tag present but misconfigured: "${viewportContent}". Use width=device-width, initial-scale=1.` };
  }

  function sslCard(): { status: CardStatus; description: string } {
    if (!hasSSL) return { status: "fail", description: "Site is HTTP only. SSL is a confirmed Google ranking factor — migrate to HTTPS." };
    const mixed = html.includes('src="http://') || html.includes('href="http://');
    if (mixed) return { status: "warning", description: "HTTPS enabled but mixed content (HTTP resources) detected. Fix to avoid browser security warnings." };
    return { status: "pass", description: "HTTPS active with no mixed content. Meets Google's security requirements." };
  }

  const categories = [
    { name: "Meta Tags",         icon: "🏷️", ...titleCard() },
    { name: "Meta Description",  icon: "📝", ...metaCard() },
    { name: "Heading Structure", icon: "📋", ...headingCard() },
    { name: "Images & Alt Tags", icon: "🖼️", ...imageCard() },
    { name: "Mobile Friendly",   icon: "📱", ...mobileCard() },
    { name: "SSL & Security",    icon: "🔒", ...sslCard() },
  ];

  const result: AuditResult = { url: finalUrl, score, checks, categories };
  return json(result);
}
