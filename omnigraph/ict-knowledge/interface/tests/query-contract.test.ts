import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const conceptsQueryUrl = new URL("../../queries/concepts.gq", import.meta.url);
const documentsQueryUrl = new URL("../../queries/documents.gq", import.meta.url);
const citationsQueryUrl = new URL("../../queries/citations.gq", import.meta.url);
const notebookUrl = new URL("../ict-knowledge.notebook.yaml", import.meta.url);
const neoIndustrialUrl = new URL("../public/neo-industrial.js", import.meta.url);
const neoIndustrialCssUrl = new URL("../public/neo-industrial.css", import.meta.url);
const interfaceServerUrl = new URL("../src/server.ts", import.meta.url);
const edgeConfigUrl = new URL("../../deploy/cloudflare/wrangler.jsonc", import.meta.url);

const expectedColumns: Record<string, readonly string[]> = {
  projection_status: [
    "projectionId",
    "framework",
    "schemaVersion",
    "corpusSha256",
    "documentCount",
    "sectionCount",
    "citationCount",
    "nodeCount",
    "edgeCount",
    "recordCount",
  ],
  get_concept: [
    "id",
    "title",
    "definition",
    "confidence",
    "yearIntroduced",
    "yearRefined",
    "tags",
  ],
  resolve_alias: ["id", "title", "confidence", "label"],
  search_concepts: [
    "id",
    "title",
    "definition",
    "confidence",
    "yearIntroduced",
  ],
  semantic_search_concepts: [
    "id",
    "title",
    "definition",
    "confidence",
    "yearIntroduced",
  ],
  concept_context: [
    "id",
    "title",
    "definition",
    "confidence",
    "yearIntroduced",
    "yearRefined",
    "categoryId",
    "categoryName",
    "path",
    "sha256",
  ],
  concepts_by_category: [
    "id",
    "title",
    "confidence",
    "yearIntroduced",
    "yearRefined",
  ],
  concepts_by_confidence: [
    "id",
    "title",
    "confidence",
    "yearIntroduced",
    "yearRefined",
  ],
  concepts_by_year: [
    "id",
    "title",
    "confidence",
    "yearIntroduced",
    "yearRefined",
  ],
  source_impact: [
    "sourceId",
    "description",
    "publisher",
    "id",
    "title",
    "confidence",
  ],
  semantic_search_criteria: ["id", "title", "criterionId", "expression"],
  concept_criteria: ["id", "title", "criterionId", "expression"],
  concept_timeframes: ["id", "title", "code", "kind"],
  concept_sources: [
    "id",
    "title",
    "sourceId",
    "description",
    "publisher",
    "year",
    "publicationSourceId",
    "publicationSource",
    "publicationKind",
  ],
  reference_neighbors: ["id", "title", "confidence", "yearIntroduced"],
  ontology_quality: ["id", "title", "confidence"],
  get_wiki_document: ["path", "title", "kind", "content", "sha256"],
  wiki_document_inventory: ["path", "title", "kind", "sha256"],
  document_sections: [
    "path",
    "title",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
    "sha256",
  ],
  concept_sections: [
    "id",
    "title",
    "path",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
    "sha256",
  ],
  get_concept_section: [
    "id",
    "title",
    "path",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
    "sha256",
  ],
  search_wiki_sections: [
    "path",
    "title",
    "kind",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
  ],
  semantic_search_wiki_sections: [
    "path",
    "title",
    "kind",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
  ],
  hybrid_search_wiki_sections: [
    "path",
    "title",
    "kind",
    "heading",
    "sectionSlug",
    "ordinal",
    "content",
  ],
  semantic_search_wiki_documents: ["path", "title", "kind", "sha256"],
  documents_without_sections: ["path", "title", "kind", "sha256"],
  concept_citations: [
    "id",
    "title",
    "sourceId",
    "sourceDescription",
    "publisher",
    "sourceYear",
    "publicationSourceId",
    "publicationSource",
    "ordinal",
    "note",
    "locator",
    "locatorKind",
    "locatorStatus",
    "quotedEvidence",
    "citationsSectionSha256",
  ],
  source_citations: [
    "sourceId",
    "sourceDescription",
    "id",
    "title",
    "confidence",
    "ordinal",
    "note",
    "locator",
    "locatorKind",
    "locatorStatus",
  ],
  semantic_search_citations: [
    "citationKey",
    "id",
    "title",
    "sourceId",
    "note",
    "locator",
    "locatorStatus",
  ],
  concepts_without_citations: ["id", "title", "confidence"],
  sources_without_registry_document: [
    "sourceId",
    "description",
    "publisher",
    "year",
  ],
};

test("stored queries preserve the notebook's stable column contract", async () => {
  const sources = await Promise.all(
    [conceptsQueryUrl, documentsQueryUrl, citationsQueryUrl].map((url) =>
      readFile(url, "utf8"),
    ),
  );
  const observedNames: string[] = [];
  for (const source of sources) {
    const queryStarts = [...source.matchAll(/^query\s+(\w+)/gm)];
    for (const [index, match] of queryStarts.entries()) {
      const queryName = match[1];
      assert.ok(queryName, "query declaration must have a name");
      observedNames.push(queryName);
      const querySource = source.slice(
        match.index,
        queryStarts[index + 1]?.index ?? source.length,
      );
      const returnBlock = /\breturn\s*\{([\s\S]*?)\n\s*\}/.exec(querySource)?.[1];
      assert.ok(returnBlock, `${queryName} must declare an explicit return block`);
      const actualColumns = [...returnBlock.matchAll(/\bas\s+(\w+)/g)].map(
        (alias) => alias[1],
      );

      assert.deepEqual(
        actualColumns,
        expectedColumns[queryName],
        `${queryName} output aliases changed without updating the notebook contract`,
      );
    }
  }
  assert.deepEqual(new Set(observedNames), new Set(Object.keys(expectedColumns)));
});

test("notebook defaults target populated normalized search and provenance states", async () => {
  const [queries, notebook, neoIndustrial, neoIndustrialCss] = await Promise.all([
    readFile(conceptsQueryUrl, "utf8"),
    readFile(notebookUrl, "utf8"),
    readFile(neoIndustrialUrl, "utf8"),
    readFile(neoIndustrialCssUrl, "utf8"),
  ]);
  assert.match(queries, /search\(\$c\.searchText, \$q\)/);
  assert.match(notebook, /default: fair value gap/);
  assert.match(notebook, /default: ICT-2022-MENTORSHIP-OVERVIEW/);
  assert.doesNotMatch(notebook, /default: ICT-2022-E03/);
  assert.match(
    notebook,
    /All concepts have a citation path\. No untraced units found\./,
  );
  assert.match(
    neoIndustrial,
    /No concepts match this search\. Try another concept name or abbreviation\./,
  );
  assert.match(
    neoIndustrial,
    /No concepts cite this source ID\. Try another registered source\./,
  );
  assert.match(
    neoIndustrial,
    /All concepts have a citation path\. No untraced units found\./,
  );
  assert.match(neoIndustrial, /function shouldEnhanceForMutations\(records\)/);
  assert.match(neoIndustrial, /new MutationObserver\(function \(records\)/);
  assert.match(neoIndustrial, /badge\.dataset\.neoEnum = value/);
  assert.match(neoIndustrial, /card\.dataset\.neoContext = cardContext\(card\.id\)/);
  assert.match(neoIndustrial, /function enhanceReferenceNetwork\(\)/);
  assert.match(neoIndustrial, /new IntersectionObserver\(/);
  assert.match(neoIndustrial, /row\.sourceRow\.click\(\)/);
  assert.match(neoIndustrial, /scroller\.scrollBy\(\{/);
  assert.match(neoIndustrial, /tableViewport\.hidden = true/);
  assert.match(neoIndustrial, /previous\.neoTableViewport === tableViewport/);
  assert.match(neoIndustrial, /tableViewport\.classList\.remove\("neo-context-network__table"\)/);
  assert.match(neoIndustrial, /listButton\.setAttribute\("aria-controls", tableViewport\.id\)/);
  assert.match(neoIndustrialCss, /scroll-snap-type: x proximity/);
  assert.match(neoIndustrialCss, /\.neo-network-edge\.is-active/);
  assert.match(neoIndustrialCss, /\.neo-context-network__table\[hidden\]/);
});

test("browser and edge asset caches share one release identity", async () => {
  const [server, edgeConfigSource] = await Promise.all([
    readFile(interfaceServerUrl, "utf8"),
    readFile(edgeConfigUrl, "utf8"),
  ]);
  const interfaceVersion = /NEO_INDUSTRIAL_ASSET_VERSION = "([^"]+)"/.exec(server)?.[1];
  const edgeVersion = (JSON.parse(edgeConfigSource) as {
    vars?: { ASSET_VERSION?: string };
  }).vars?.ASSET_VERSION;

  assert.ok(interfaceVersion, "interface asset version must be declared");
  assert.equal(interfaceVersion, edgeVersion);
});
