import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const conceptsQueryUrl = new URL("../../queries/concepts.gq", import.meta.url);

const expectedColumns: Record<string, readonly string[]> = {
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
  source_impact: ["sourceId", "description", "id", "title", "confidence"],
  reference_neighbors: ["id", "title", "confidence", "yearIntroduced"],
  ontology_quality: ["id", "title", "confidence"],
};

test("stored queries preserve the notebook's stable column contract", async () => {
  const source = await readFile(conceptsQueryUrl, "utf8");
  const queryStarts = [...source.matchAll(/^query\s+(\w+)/gm)];

  assert.deepEqual(
    queryStarts.map((match) => match[1]),
    Object.keys(expectedColumns),
  );

  for (const [index, match] of queryStarts.entries()) {
    const queryName = match[1];
    assert.ok(queryName, "query declaration must have a name");
    const querySource = source.slice(
      match.index,
      queryStarts[index + 1]?.index ?? source.length,
    );
    const actualColumns = [...querySource.matchAll(/\bas\s+(\w+)/g)].map(
      (alias) => alias[1],
    );

    assert.deepEqual(
      actualColumns,
      expectedColumns[queryName],
      `${queryName} output aliases changed without updating the notebook contract`,
    );
  }
});
