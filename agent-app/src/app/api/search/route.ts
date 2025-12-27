import { NextResponse } from "next/server";
import { translateText } from "@/lib/translator";

type WikiSummary = {
  title: string;
  extract: string;
  content_urls?: {
    desktop?: {
      page?: string;
    };
  };
};

const WIKI_BASE = "https://en.wikipedia.org";

async function fetchSummary(query: string): Promise<WikiSummary | null> {
  const normalized = query.trim();
  if (!normalized) return null;

  const headers = {
    "User-Agent": "AgenticTutor/1.0",
    "Accept-Language": "en",
  };

  const slug = normalized.replace(/\s+/g, "_");
  const summaryUrl = `${WIKI_BASE}/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
  const summaryResponse = await fetch(summaryUrl, {
    headers,
    cache: "no-store",
  });

  if (summaryResponse.ok) {
    const data = (await summaryResponse.json()) as WikiSummary;
    if (data.extract?.trim()) {
      return data;
    }
  }

  const searchUrl = `${WIKI_BASE}/w/rest.php/v1/search/title?q=${encodeURIComponent(normalized)}&limit=1`;
  const searchResponse = await fetch(searchUrl, {
    headers,
    cache: "no-store",
  });

  if (!searchResponse.ok) {
    return null;
  }

  const searchData = (await searchResponse.json()) as {
    pages?: Array<{ title: string }>;
  };

  const candidate = searchData.pages?.[0];
  if (!candidate?.title) {
    return null;
  }

  const refinedSlug = candidate.title.replace(/\s+/g, "_");
  const refinedUrl = `${WIKI_BASE}/api/rest_v1/page/summary/${encodeURIComponent(refinedSlug)}`;
  const refinedResponse = await fetch(refinedUrl, {
    headers,
    cache: "no-store",
  });

  if (!refinedResponse.ok) {
    return null;
  }

  const refinedData = (await refinedResponse.json()) as WikiSummary;
  if (!refinedData.extract?.trim()) {
    return null;
  }

  return refinedData;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const query = typeof body?.query === "string" ? body.query : "";

    if (!query.trim()) {
      return NextResponse.json(
        { error: "Query is required." },
        { status: 400 },
      );
    }

    const summary = await fetchSummary(query);

    if (!summary) {
      return NextResponse.json(
        {
          error: "No reliable summary found.",
        },
        { status: 404 },
      );
    }

    const url =
      summary.content_urls?.desktop?.page ??
      `${WIKI_BASE}/wiki/${encodeURIComponent(summary.title.replace(/\s+/g, "_"))}`;

    const persianSummary = await translateText(summary.extract, "en", "fa");

    return NextResponse.json({
      title: summary.title,
      summary: summary.extract,
      persianSummary,
      url,
      source: "Wikipedia",
    });
  } catch (error) {
    console.error("Search API error:", error);
    return NextResponse.json(
      { error: "Unexpected error while searching." },
      { status: 500 },
    );
  }
}
