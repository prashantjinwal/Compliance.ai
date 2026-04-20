import type { ScrapedRegulation, SourceResult } from "@/lib/jobs/sources/types";
import { fetchWithRetry, normalizeText } from "@/lib/jobs/sources/shared";

type FederalRegisterDocument = {
  document_number: string;
  title: string;
  abstract: string | null;
  html_url: string;
  publication_date: string;
  effective_on: string | null;
  agencies?: Array<{ name?: string | null }>;
  type: string;
  significant: boolean;
};

type FederalRegisterResponse = {
  results: FederalRegisterDocument[];
};

export async function fetchFederalRegisterRegulations(): Promise<SourceResult> {
  const url = new URL("https://www.federalregister.gov/api/v1/documents.json");
  url.searchParams.set("per_page", "100");
  url.searchParams.set("order", "newest");
  [
    "document_number",
    "title",
    "abstract",
    "html_url",
    "publication_date",
    "effective_on",
    "agencies",
    "type",
    "significant"
  ].forEach((field) => url.searchParams.append("fields[]", field));

  const response = await fetchWithRetry(url, {
    headers: {
      Accept: "application/json"
    },
    next: { revalidate: 0 }
  });

  const payload = (await response.json()) as FederalRegisterResponse;

  const candidateDocuments = payload.results.filter(
    (document) => document.type === "RULE" || document.type === "PROPOSED_RULE"
  );
  const filteredDocuments =
    candidateDocuments.filter((document) => document.significant).length > 0
      ? candidateDocuments.filter((document) => document.significant)
      : candidateDocuments;

  const regulations: ScrapedRegulation[] = filteredDocuments
    .map((document) => ({
      externalId: `federal-register:${document.document_number}`,
      title: normalizeText(document.title, "Untitled Federal Register item"),
      summary: normalizeText(document.abstract, "No abstract provided."),
      fullText: normalizeText(document.abstract, document.title),
      source: "FEDERAL_REGISTER",
      sourceUrl: document.html_url,
      jurisdiction: "United States",
      category:
        document.agencies
          ?.map((agency) => agency.name?.trim())
          .filter((agency): agency is string => Boolean(agency))
          .join(", ") || "Federal rulemaking",
      effectiveDate: new Date(document.effective_on ?? document.publication_date),
      publishedDate: new Date(document.publication_date),
      status: document.type === "PROPOSED_RULE" ? "DRAFT" : "ACTIVE",
      industries: ["financial-services", "regulated-industries"],
      organizationId: null
    }));

  return {
    source: "FEDERAL_REGISTER",
    regulations
  };
}
