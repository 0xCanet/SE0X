import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";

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

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function POST(req: NextRequest) {
  let body: { audit?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  if (!body.audit || typeof body.audit !== "object") {
    return json({ error: 'Missing required field "audit".' }, 400);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return json({ error: "ANTHROPIC_API_KEY is not configured." }, 500);
  }

  const client = new Anthropic({ apiKey });

  const auditSummary = JSON.stringify(body.audit, null, 2);

  let message;
  try {
    message = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      system:
        "You are an SEO expert. Given an SEO audit result, provide 3 specific, actionable recommendations. Be concise, practical, and direct. Format as JSON array: [{issue, recommendation, impact: 'high'|'medium'|'low'}]",
      messages: [
        {
          role: "user",
          content: `Here is the SEO audit result:\n\n${auditSummary}`,
        },
      ],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return json({ error: `Anthropic API error: ${msg.slice(0, 200)}` }, 502);
  }

  const rawText =
    message.content[0].type === "text" ? message.content[0].text : "";

  // Extract JSON array from the response (may be wrapped in markdown code fences)
  const jsonMatch = rawText.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    return json({ error: "Could not parse recommendations from AI response." }, 502);
  }

  let recommendations: unknown;
  try {
    recommendations = JSON.parse(jsonMatch[0]);
  } catch {
    return json({ error: "Invalid JSON in AI response." }, 502);
  }

  return json({ recommendations });
}
