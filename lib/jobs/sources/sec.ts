import type { ScrapedRegulation, SourceResult } from "@/lib/jobs/sources/types";
import { fetchWithRetry, normalizeText } from "@/lib/jobs/sources/shared";

type SecHit = {
  _id?: string;
  _source?: {
    display_names?: string[];
    file_date?: string;
    period_ending?: string;
    form?: string;
    filing_type?: string;
    adsh?: string;
  };
};

type SecResponse = {
  hits?: {
    hits?: SecHit[];
  };
};

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function fetchSecRegulations(): Promise<SourceResult> {
  const today = new Date();
  const lastWeek = new Date();
  lastWeek.setDate(today.getDate() - 7);

  const url = new URL("https://efts.sec.gov/LATEST/search-index");
  url.searchParams.set("q", "compliance");
  url.searchParams.set("dateRange", "custom");
  url.searchParams.set("startdt", formatDate(lastWeek));
  url.searchParams.set("enddt", formatDate(today));
  url.searchParams.set("forms", "33-10999,34-10998,8-K,10-K,10-Q");

  const response = await fetchWithRetry(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "ComplianceIQ/0.1 (compliance monitoring)"
    },
    next: { revalidate: 0 }
  });

  const payload = (await response.json()) as SecResponse;

  const regulations: ScrapedRegulation[] = (payload.hits?.hits ?? []).map((hit) => {
    const source = hit._source;
    const displayTitle =
      source?.display_names?.find(Boolean) ||
      `SEC filing ${source?.form ?? "unknown"} ${source?.adsh ?? hit._id ?? ""}`.trim();
    const publishedDate = new Date(source?.file_date ?? today.toISOString());
    const filingReference = source?.adsh ?? hit._id ?? crypto.randomUUID();

    return {
      externalId: `sec:${filingReference}`,
      title: normalizeText(displayTitle, "SEC compliance filing"),
      summary: `SEC filing ${source?.form ?? "unknown"} matched the compliance search feed.`,
      fullText: normalizeText(displayTitle, "SEC compliance filing"),
      source: "SEC",
      sourceUrl: `https://www.sec.gov/Archives/${filingReference}`,
      jurisdiction: "United States",
      category: source?.filing_type ?? source?.form ?? "SEC filing",
      effectiveDate: new Date(source?.period_ending ?? source?.file_date ?? today.toISOString()),
      publishedDate,
      status: "ACTIVE",
      industries: ["financial-services", "public-companies"],
      organizationId: null
    };
  });

  return {
    source: "SEC",
    regulations
  };
}
