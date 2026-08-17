/**
 * Edge copy of the reviewed browser query contract. The repository-level
 * contract test prevents drift from the BFF copy.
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
