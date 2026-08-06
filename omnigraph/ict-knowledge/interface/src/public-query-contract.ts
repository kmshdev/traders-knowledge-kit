/**
 * Browser-visible Omnigraph operations.
 *
 * This list is intentionally narrower than the graph's complete stored-query
 * registry. Adding a query to `queries/` does not make it public: it must be
 * reviewed and added here (and to the matching Cloudflare contract) first.
 */
export const PUBLIC_STORED_READ_QUERY_NAMES = [
  "concept_citations",
  "concept_context",
  "concept_criteria",
  "concept_sections",
  "concept_timeframes",
  "concepts_by_category",
  "concepts_by_confidence",
  "concepts_by_year",
  "get_concept",
  "get_wiki_document",
  "ontology_quality",
  "projection_status",
  "reference_neighbors",
  "resolve_alias",
  "search_concepts",
  "search_wiki_sections",
  "semantic_search_concepts",
  "semantic_search_wiki_documents",
  "semantic_search_wiki_sections",
  "hybrid_search_wiki_sections",
  "source_impact",
] as const;

export const PUBLIC_STORED_READ_QUERIES: ReadonlySet<string> = new Set(
  PUBLIC_STORED_READ_QUERY_NAMES,
);

export function filterPublicQueryCatalog(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value["queries"])) return value;
  return {
    ...value,
    queries: value["queries"].filter(
      (entry) =>
        isRecord(entry) &&
        typeof entry["name"] === "string" &&
        PUBLIC_STORED_READ_QUERIES.has(entry["name"]),
    ),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
