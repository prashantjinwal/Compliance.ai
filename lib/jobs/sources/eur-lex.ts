import type { ScrapedRegulation, SourceResult } from "@/lib/jobs/sources/types";
import { fetchWithRetry } from "@/lib/jobs/sources/shared";

type SparqlBinding = {
  work?: { value: string };
  title?: { value: string };
  date?: { value: string };
};

type SparqlResponse = {
  results?: {
    bindings?: SparqlBinding[];
  };
};

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function createSparqlQuery(fromDate: string) {
  return `
    PREFIX eli: <http://data.europa.eu/eli/ontology#>
    PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
    SELECT ?work ?title ?date WHERE {
      ?work a eli:LegalResource ;
            eli:date_document ?date ;
            eli:title ?title .
      FILTER(?date >= "${fromDate}"^^xsd:date)
    }
    LIMIT 50
  `;
}

export async function fetchEurLexRegulations(): Promise<SourceResult> {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

  const url = new URL("https://publications.europa.eu/webapi/rdf/sparql");
  url.searchParams.set("query", createSparqlQuery(formatDate(ninetyDaysAgo)));
  url.searchParams.set("format", "application/sparql-results+json");

  const response = await fetchWithRetry(url, {
    headers: {
      Accept: "application/sparql-results+json"
    },
    next: { revalidate: 0 }
  });

  const payload = (await response.json()) as SparqlResponse;

  const regulations: ScrapedRegulation[] = (payload.results?.bindings ?? [])
    .filter((binding) => binding.work?.value && binding.title?.value && binding.date?.value)
    .map((binding) => {
      const workUrl = binding.work!.value;
      const title = binding.title!.value.trim();
      const publishedDate = new Date(binding.date!.value);

      return {
        externalId: `eur-lex:${workUrl}`,
        title,
        summary: `Recent EUR-Lex publication: ${title}`,
        fullText: title,
        source: "EUR_LEX",
        sourceUrl: workUrl,
        jurisdiction: "EU",
        category: "EU regulation",
        effectiveDate: publishedDate,
        publishedDate,
        status: "ACTIVE",
        industries: ["eu", "regulated-industries"],
        organizationId: null
      };
    });

  return {
    source: "EUR_LEX",
    regulations
  };
}
