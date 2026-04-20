export const indiaComplianceFrameworks = [
  "DPDP Act",
  "CERT-In Directions",
  "RBI Cyber Security",
  "SEBI / NSE circulars",
  "Companies Act",
  "Labour and payroll obligations"
] as const;

export const indiaRiskDepartments = [
  "Legal",
  "IT Security",
  "Engineering",
  "Finance",
  "HR",
  "Operations"
] as const;

export function isIndiaCountry(country?: string | null) {
  const normalized = (country ?? "").trim().toLowerCase();
  return normalized === "india" || normalized === "in" || normalized.includes("bharat");
}

export function isIndiaJurisdiction(jurisdiction?: string | null) {
  const normalized = (jurisdiction ?? "").trim().toLowerCase();
  return normalized === "india" || normalized === "in" || normalized.includes("india");
}

export function indiaAnalysisGuidance() {
  return [
    "Treat this as an India-focused compliance analysis.",
    "Prioritize Indian obligations such as the DPDP Act, CERT-In directions, RBI, SEBI, IRDAI, MCA, labour, tax, and sector-specific circulars when relevant.",
    "If the uploaded text is an internal company policy, agreement, audit report, or vendor document, identify where the document creates or exposes compliance gaps against Indian obligations.",
    "Call out exact clauses, control gaps, reporting deadlines, record retention duties, vendor obligations, breach reporting duties, and data handling requirements when present."
  ].join(" ");
}
