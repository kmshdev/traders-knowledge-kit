export const RECONCILIATION_STATES = [
  "aligned",
  "partial",
  "divergent",
] as const;

export type ReconciliationState = (typeof RECONCILIATION_STATES)[number];
export type AnnotationTone = "neutral" | "signal" | "muted";

const ANNOTATION_TONES: readonly AnnotationTone[] = ["neutral", "signal", "muted"];
const MARKER_POSITIONS: readonly MarkerPosition[] = ["aboveBar", "belowBar", "inBar"];
const MARKER_SHAPES: readonly MarkerShape[] = [
  "circle",
  "square",
  "arrowUp",
  "arrowDown",
];

export interface TeachingCandle {
  readonly sourceIndex: number;
  readonly sourceDate: string;
  readonly time: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

export interface LevelAnnotation {
  readonly kind: "level";
  readonly fromTime: number;
  readonly toTime: number;
  readonly price: number;
  readonly label: string;
  readonly tone: AnnotationTone;
  readonly dash?: boolean;
}

export interface ZoneAnnotation {
  readonly kind: "zone";
  readonly fromTime: number;
  readonly toTime: number;
  readonly top: number;
  readonly bottom: number;
  readonly label: string;
  readonly tone: AnnotationTone;
  readonly hatch?: boolean;
}

export type TeachingAnnotation = LevelAnnotation | ZoneAnnotation;

export type MarkerPosition = "aboveBar" | "belowBar" | "inBar";
export type MarkerShape = "circle" | "square" | "arrowUp" | "arrowDown";

export interface TeachingMarker {
  readonly time: number;
  readonly position: MarkerPosition;
  readonly shape: MarkerShape;
  readonly text: string;
  readonly tone: AnnotationTone;
}

export interface TeachingEvidence {
  readonly id: string;
  readonly label: string;
  readonly detector: string;
  readonly governed: string;
  readonly reconciliation: ReconciliationState;
  readonly takeaway: string;
  readonly definitionPaths: readonly string[];
  readonly annotations: readonly TeachingAnnotation[];
  readonly markers: readonly TeachingMarker[];
}

export interface TeachingStep {
  readonly number: number;
  readonly slug: string;
  readonly shortTitle: string;
  readonly title: string;
  readonly summary: string;
  readonly evidenceIds: readonly string[];
  readonly range: {
    readonly fromTime: number;
    readonly toTime: number;
  };
}

export interface TeachingFixture {
  readonly schemaVersion: 1;
  readonly story: {
    readonly id: string;
    readonly title: string;
    readonly insight: string;
    readonly market: string;
    readonly timeframe: string;
    readonly displayTimeZone: "America/New_York";
    readonly caveat: string;
  };
  readonly provenance: {
    readonly upstreamRepository: string;
    readonly upstreamCommit: string;
    readonly upstreamVersion: string;
    readonly upstreamFixture: string;
    readonly upstreamLicense: "MIT";
    readonly canonicalRepository: string;
    readonly sourceTimeBasis: string;
    readonly generatedAt: string;
  };
  readonly candles: readonly TeachingCandle[];
  readonly evidence: readonly TeachingEvidence[];
  readonly steps: readonly TeachingStep[];
}

export function assertTeachingFixture(value: unknown): asserts value is TeachingFixture {
  if (!isRecord(value)) throw new Error("teaching fixture must be an object");
  if (value["schemaVersion"] !== 1) {
    throw new Error("unsupported teaching fixture schema version");
  }

  validateStory(value["story"]);
  validateProvenance(value["provenance"]);
  const candleTimes = validateCandles(value["candles"]);
  const evidenceIds = validateEvidence(value["evidence"], candleTimes);
  validateSteps(value["steps"], candleTimes, evidenceIds);
}

function validateStory(value: unknown): void {
  const story = requireRecord(value, "story");
  requireString(story, "id", "story");
  requireString(story, "title", "story");
  requireString(story, "insight", "story");
  requireString(story, "market", "story");
  requireString(story, "timeframe", "story");
  requireString(story, "caveat", "story");
  if (story["displayTimeZone"] !== "America/New_York") {
    throw new Error("teaching fixture must display time in America/New_York");
  }
}

function validateProvenance(value: unknown): void {
  const provenance = requireRecord(value, "provenance");
  for (const key of [
    "upstreamRepository",
    "upstreamCommit",
    "upstreamVersion",
    "upstreamFixture",
    "canonicalRepository",
    "sourceTimeBasis",
    "generatedAt",
  ]) {
    requireString(provenance, key, "provenance");
  }
  if (provenance["upstreamLicense"] !== "MIT") {
    throw new Error("upstream fixture license must be MIT");
  }
}

function validateCandles(value: unknown): ReadonlySet<number> {
  const candles = requireArray(value, "candles");
  if (candles.length < 32 || candles.length > 128) {
    throw new Error("teaching fixture must contain between 32 and 128 candles");
  }
  let previousTime = -Infinity;
  const candleTimes = new Set<number>();
  for (const [index, rawCandle] of candles.entries()) {
    const candle = requireRecord(rawCandle, `candles[${index}]`);
    const time = requireFiniteNumber(candle, "time", `candles[${index}]`);
    if (!Number.isInteger(time) || time <= previousTime) {
      throw new Error(`candles[${index}].time must be an ascending whole-second value`);
    }
    previousTime = time;
    candleTimes.add(time);
    requireFiniteNumber(candle, "sourceIndex", `candles[${index}]`);
    requireString(candle, "sourceDate", `candles[${index}]`);
    const open = requireFiniteNumber(candle, "open", `candles[${index}]`);
    const high = requireFiniteNumber(candle, "high", `candles[${index}]`);
    const low = requireFiniteNumber(candle, "low", `candles[${index}]`);
    const close = requireFiniteNumber(candle, "close", `candles[${index}]`);
    if (high < Math.max(open, close) || low > Math.min(open, close) || low > high) {
      throw new Error(`candles[${index}] has invalid OHLC bounds`);
    }
  }
  return candleTimes;
}

function validateEvidence(
  value: unknown,
  candleTimes: ReadonlySet<number>,
): ReadonlySet<string> {
  const evidence = requireArray(value, "evidence");
  const evidenceIds = new Set<string>();
  for (const [index, rawEvidence] of evidence.entries()) {
    validateEvidenceEntry(rawEvidence, index, candleTimes, evidenceIds);
  }
  return evidenceIds;
}

function validateEvidenceEntry(
  value: unknown,
  index: number,
  candleTimes: ReadonlySet<number>,
  evidenceIds: Set<string>,
): void {
    const label = `evidence[${index}]`;
    const item = requireRecord(value, label);
    const id = requireString(item, "id", label);
    if (evidenceIds.has(id)) throw new Error(`duplicate evidence id: ${id}`);
    evidenceIds.add(id);
    requireString(item, "label", label);
    requireString(item, "detector", label);
    requireString(item, "governed", label);
    requireString(item, "takeaway", label);
    if (!RECONCILIATION_STATES.includes(item["reconciliation"] as ReconciliationState)) {
      throw new Error(`evidence[${index}] has an invalid reconciliation state`);
    }

    const paths = requireArray(item["definitionPaths"], `${label}.definitionPaths`);
    if (paths.length === 0) throw new Error(`evidence[${index}] needs a definition path`);
    for (const path of paths) {
      if (typeof path !== "string" || !path.startsWith("concepts/") || !path.endsWith(".md")) {
        throw new Error(`evidence[${index}] has an invalid canonical definition path`);
      }
    }

    validateEvidenceGeometry(item, index, candleTimes);
}

function validateEvidenceGeometry(
  item: Record<string, unknown>,
  evidenceIndex: number,
  candleTimes: ReadonlySet<number>,
): void {
    for (const collectionName of ["annotations", "markers"] as const) {
      const collection = requireArray(
        item[collectionName],
        `evidence[${evidenceIndex}].${collectionName}`,
      );
      for (const [entryIndex, entry] of collection.entries()) {
        const label = `evidence[${evidenceIndex}].${collectionName}[${entryIndex}]`;
        const record = requireRecord(entry, label);
        for (const key of collectionName === "annotations"
          ? annotationTimes(record)
          : ["time"]) {
          const time = requireFiniteNumber(
            record,
            key,
            label,
          );
          if (!candleTimes.has(time)) {
            throw new Error(
              `evidence[${evidenceIndex}] references a time outside the candle fixture`,
            );
          }
        }
        if (collectionName === "annotations") validateAnnotation(record, label);
        else validateMarker(record, label);
      }
    }
}

function validateSteps(
  value: unknown,
  candleTimes: ReadonlySet<number>,
  evidenceIds: ReadonlySet<string>,
): void {
  const steps = requireArray(value, "steps");
  if (steps.length !== 7) throw new Error("teaching fixture must contain exactly seven steps");
  const slugs = new Set<string>();
  for (const [index, rawStep] of steps.entries()) {
    const step = requireRecord(rawStep, `steps[${index}]`);
    if (step["number"] !== index + 1) throw new Error("teaching steps must be numbered 1 through 7");
    const slug = requireString(step, "slug", `steps[${index}]`);
    if (slugs.has(slug)) throw new Error(`duplicate step slug: ${slug}`);
    slugs.add(slug);
    requireString(step, "shortTitle", `steps[${index}]`);
    requireString(step, "title", `steps[${index}]`);
    requireString(step, "summary", `steps[${index}]`);
    const ids = requireArray(step["evidenceIds"], `steps[${index}].evidenceIds`);
    if (ids.length === 0) throw new Error(`steps[${index}] must reference evidence`);
    for (const id of ids) {
      if (typeof id !== "string" || !evidenceIds.has(id)) {
        throw new Error(`steps[${index}] references unknown evidence: ${String(id)}`);
      }
    }
    const range = requireRecord(step["range"], `steps[${index}].range`);
    const fromTime = requireFiniteNumber(range, "fromTime", `steps[${index}].range`);
    const toTime = requireFiniteNumber(range, "toTime", `steps[${index}].range`);
    if (!candleTimes.has(fromTime) || !candleTimes.has(toTime) || fromTime >= toTime) {
      throw new Error(`steps[${index}] has an invalid visible range`);
    }
  }
}

function validateAnnotation(value: Record<string, unknown>, label: string): void {
  const kind = value["kind"];
  requireString(value, "label", label);
  requireTone(value, label);
  const fromTime = requireFiniteNumber(value, "fromTime", label);
  const toTime = requireFiniteNumber(value, "toTime", label);
  if (fromTime > toTime) throw new Error(`${label} must have an ascending time range`);

  if (kind === "level") {
    requireFiniteNumber(value, "price", label);
    if (value["dash"] !== undefined && typeof value["dash"] !== "boolean") {
      throw new Error(`${label}.dash must be boolean when present`);
    }
    return;
  }
  if (kind === "zone") {
    const top = requireFiniteNumber(value, "top", label);
    const bottom = requireFiniteNumber(value, "bottom", label);
    if (top < bottom) throw new Error(`${label}.top must be at or above bottom`);
    if (value["hatch"] !== undefined && typeof value["hatch"] !== "boolean") {
      throw new Error(`${label}.hatch must be boolean when present`);
    }
    return;
  }
  throw new Error(`${label}.kind is not supported`);
}

function validateMarker(value: Record<string, unknown>, label: string): void {
  requireString(value, "text", label);
  requireTone(value, label);
  if (!MARKER_POSITIONS.includes(value["position"] as MarkerPosition)) {
    throw new Error(`${label}.position is not supported`);
  }
  if (!MARKER_SHAPES.includes(value["shape"] as MarkerShape)) {
    throw new Error(`${label}.shape is not supported`);
  }
}

function requireTone(value: Record<string, unknown>, label: string): void {
  if (!ANNOTATION_TONES.includes(value["tone"] as AnnotationTone)) {
    throw new Error(`${label}.tone is not supported`);
  }
}

function annotationTimes(value: Record<string, unknown>): readonly string[] {
  if (value["kind"] === "level" || value["kind"] === "zone") {
    return ["fromTime", "toTime"];
  }
  throw new Error(`unknown teaching annotation kind: ${String(value["kind"])}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  return value;
}

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value;
}

function requireString(
  value: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const item = value[key];
  if (typeof item !== "string" || item.trim() === "") {
    throw new Error(`${label}.${key} must be a non-empty string`);
  }
  return item;
}

function requireFiniteNumber(
  value: Record<string, unknown>,
  key: string,
  label: string,
): number {
  const item = value[key];
  if (typeof item !== "number" || !Number.isFinite(item)) {
    throw new Error(`${label}.${key} must be a finite number`);
  }
  return item;
}
