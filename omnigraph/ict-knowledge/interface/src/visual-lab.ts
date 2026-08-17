import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  type CandlestickData,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { animate } from "motion/mini";

import {
  assertTeachingFixture,
  type AnnotationTone,
  type TeachingAnnotation,
  type TeachingEvidence,
  type TeachingFixture,
  type TeachingMarker,
  type TeachingStep,
} from "./visual-lab-contract.js";
import {
  createTeachingPresentation,
  resolveTeachingStepSelection,
  type TeachingPresentation,
} from "./visual-lab-presenter.js";

interface ChartPalette {
  readonly background: string;
  readonly ink: string;
  readonly dim: string;
  readonly rule: string;
  readonly grid: string;
  readonly signal: string;
}

const NEW_YORK_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const NEW_YORK_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const INTEGER_FORMATTER = new Intl.NumberFormat("en-US");
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
let activeStepAnimations: ReturnType<typeof animate>[] = [];

class TeachingOverlayPrimitive implements ISeriesPrimitive<Time> {
  private annotations: readonly TeachingAnnotation[] = [];
  private chart: SeriesAttachedParameter<Time>["chart"] | null = null;
  private series: SeriesAttachedParameter<Time>["series"] | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly view = new TeachingOverlayView(this);

  public constructor(private readonly palette: ChartPalette) {}

  public attached(parameters: SeriesAttachedParameter<Time>): void {
    this.chart = parameters.chart;
    this.series = parameters.series;
    this.requestUpdate = parameters.requestUpdate;
  }

  public detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  public setAnnotations(annotations: readonly TeachingAnnotation[]): void {
    this.annotations = annotations;
    this.requestUpdate?.();
  }

  public draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const chart = this.chart;
    const series = this.series;
    if (!chart || !series || this.annotations.length === 0) return;

    target.useBitmapCoordinateSpace((scope) => {
      const context = scope.context;
      const horizontalRatio = scope.horizontalPixelRatio;
      const verticalRatio = scope.verticalPixelRatio;
      context.save();

      for (const annotation of this.annotations) {
        const from = chart.timeScale().timeToCoordinate(asTimestamp(annotation.fromTime));
        const to = chart.timeScale().timeToCoordinate(asTimestamp(annotation.toTime));
        if (from === null || to === null) continue;

        const rawLeft = Math.round(Math.min(from, to) * horizontalRatio);
        const rawRight = Math.round(Math.max(from, to) * horizontalRatio);
        if (rawRight < 0 || rawLeft > scope.bitmapSize.width) continue;
        const left = Math.max(0, rawLeft);
        const right = Math.min(scope.bitmapSize.width, rawRight);
        const color = toneColor(annotation.tone, this.palette);
        const label =
          scope.bitmapSize.width / horizontalRatio < 520
            ? compactChartLabel(annotation.label)
            : annotation.label;
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = Math.max(1, horizontalRatio);
        context.setLineDash(
          annotation.kind === "level" && annotation.dash
            ? [5 * horizontalRatio, 4 * horizontalRatio]
            : [],
        );

        if (annotation.kind === "level") {
          const coordinate = series.priceToCoordinate(annotation.price);
          if (coordinate === null) continue;
          const y = Math.round(coordinate * verticalRatio);
          context.beginPath();
          context.moveTo(left, y);
          context.lineTo(right, y);
          context.stroke();
          drawLabel(context, label, left + 7 * horizontalRatio, y - 7 * verticalRatio, annotation.tone, horizontalRatio, verticalRatio, this.palette);
          continue;
        }

        const topCoordinate = series.priceToCoordinate(annotation.top);
        const bottomCoordinate = series.priceToCoordinate(annotation.bottom);
        if (topCoordinate === null || bottomCoordinate === null) continue;
        const top = Math.round(Math.min(topCoordinate, bottomCoordinate) * verticalRatio);
        const bottom = Math.round(Math.max(topCoordinate, bottomCoordinate) * verticalRatio);
        const width = Math.max(horizontalRatio, right - left);
        const height = Math.max(verticalRatio, bottom - top);

        context.save();
        context.globalAlpha = annotation.tone === "signal" ? 0.14 : 0.08;
        context.fillRect(left, top, width, height);
        context.restore();
        context.strokeRect(left, top, width, height);

        if (annotation.hatch) {
          context.save();
          context.globalAlpha = 0.24;
          context.beginPath();
          const interval = 11 * horizontalRatio;
          for (let x = left - height; x < right + height; x += interval) {
            context.moveTo(x, bottom);
            context.lineTo(x + height, top);
          }
          context.stroke();
          context.restore();
        }
        drawLabel(context, label, left + 7 * horizontalRatio, top + 16 * verticalRatio, annotation.tone, horizontalRatio, verticalRatio, this.palette);
      }
      context.restore();
    });
  }
}

class TeachingOverlayView implements IPrimitivePaneView {
  private readonly rendererInstance: TeachingOverlayRenderer;

  public constructor(primitive: TeachingOverlayPrimitive) {
    this.rendererInstance = new TeachingOverlayRenderer(primitive);
  }

  public zOrder(): "normal" {
    return "normal";
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

class TeachingOverlayRenderer implements IPrimitivePaneRenderer {
  public constructor(private readonly primitive: TeachingOverlayPrimitive) {}

  public draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    this.primitive.draw(target);
  }
}

interface VisualLabElements {
  readonly app: HTMLElement;
  readonly chart: HTMLElement;
  readonly chartFallback: HTMLElement;
  readonly chartTitle: HTMLElement;
  readonly dataCaption: HTMLElement;
  readonly dataTableBody: HTMLElement;
  readonly definitionLinks: HTMLElement;
  readonly detector: HTMLElement;
  readonly explainer: HTMLElement;
  readonly governed: HTMLElement;
  readonly next: HTMLButtonElement;
  readonly previous: HTMLButtonElement;
  readonly reconciliation: HTMLElement;
  readonly stepButtons: readonly HTMLButtonElement[];
  readonly stepNumber: HTMLElement;
  readonly stepSummary: HTMLElement;
  readonly stepStatus: HTMLElement;
  readonly stepTitle: HTMLElement;
  readonly systemStatus: HTMLElement;
  readonly takeaway: HTMLElement;
}

interface ChartController {
  readonly chart: IChartApi;
  readonly markers: ISeriesMarkersPluginApi<Time>;
  readonly overlay: TeachingOverlayPrimitive;
  readonly palette: ChartPalette;
  readonly series: ISeriesApi<"Candlestick", Time>;
}

void boot().catch((error: unknown) => {
  const fallback = document.getElementById("vl-chart-fallback");
  if (fallback) {
    fallback.textContent = `The visual fixture could not be loaded. ${errorMessage(error)} The text outline remains available.`;
  }
  document.documentElement.dataset["visualLab"] = "unavailable";
});

async function boot(): Promise<void> {
  const elements = collectElements();
  void hydrateGraphStatus(elements.systemStatus);

  const response = await fetch(elements.app.dataset["fixture"] ?? "", {
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`fixture request returned ${response.status}`);
  const fixture: unknown = await response.json();
  assertTeachingFixture(fixture);

  let chartController: ChartController | null = null;
  try {
    chartController = createTeachingChart(elements.chart, fixture);
    elements.chartFallback.hidden = true;
    document.documentElement.dataset["visualLab"] = "ready";
  } catch (error: unknown) {
    elements.chartFallback.textContent = `The chart renderer is unavailable. ${errorMessage(error)} Use the governed text comparison below.`;
    document.documentElement.dataset["visualLab"] = "text-only";
  }

  let activeIndex = initialStepIndex(fixture.steps);
  let hasRendered = false;

  const render = (index: number, historyMode: "none" | "push" | "replace"): void => {
    const previousIndex = activeIndex;
    activeIndex = clamp(index, 0, fixture.steps.length - 1);
    const presentation = createTeachingPresentation(fixture, activeIndex + 1);
    const { evidence, step } = presentation;
    renderExplanation(elements, fixture, presentation);
    renderDataTable(elements, fixture, step);
    if (chartController) renderChartStep(chartController, step, evidence);
    updateUrl(fixture, step, historyMode);
    if (hasRendered) animateStepChange(elements, activeIndex >= previousIndex ? 1 : -1);
    else hasRendered = true;
  };

  for (const button of elements.stepButtons) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      const stepNumber = Number(button.dataset["step"]);
      if (Number.isInteger(stepNumber)) render(stepNumber - 1, "push");
    });
  }
  elements.previous.addEventListener("click", (event) => {
    event.preventDefault();
    render(activeIndex - 1, "push");
  });
  elements.next.addEventListener("click", (event) => {
    event.preventDefault();
    render(activeIndex + 1, "push");
  });

  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        "a, button, input, select, textarea, summary, [contenteditable='true'], [role='button'], [role='link']",
      )
    ) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      render(activeIndex - 1, "replace");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      render(activeIndex + 1, "replace");
    } else if (event.key === "Home") {
      event.preventDefault();
      render(0, "replace");
    } else if (event.key === "End") {
      event.preventDefault();
      render(fixture.steps.length - 1, "replace");
    }
  });

  window.addEventListener("popstate", () => {
    render(initialStepIndex(fixture.steps), "none");
  });
  window.addEventListener(
    "pagehide",
    () => {
      chartController?.chart.remove();
    },
    { once: true },
  );

  render(activeIndex, "replace");
  requestAnimationFrame(() => animatePageEntrance());
}

function createTeachingChart(container: HTMLElement, fixture: TeachingFixture): ChartController {
  const palette = readChartPalette();
  const chart = createChart(container, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: palette.background },
      textColor: palette.dim,
      fontFamily: 'ui-monospace, "SFMono-Regular", Consolas, monospace',
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: palette.grid, visible: true },
      horzLines: { color: palette.grid },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: palette.signal, labelBackgroundColor: palette.signal },
      horzLine: { color: palette.dim, labelBackgroundColor: palette.background },
    },
    rightPriceScale: {
      borderColor: palette.rule,
      minimumWidth: 72,
      scaleMargins: { top: 0.12, bottom: 0.12 },
    },
    timeScale: {
      borderColor: palette.rule,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 2,
      minBarSpacing: 3,
      tickMarkFormatter: (time: Time) => formatNewYorkTime(time),
    },
    localization: {
      priceFormatter: (price: number) => price.toFixed(5),
      timeFormatter: (time: Time) => formatNewYorkDateTime(time),
    },
    handleScale: false,
    handleScroll: false,
    kineticScroll: { mouse: false, touch: false },
  });

  const series = chart.addSeries(CandlestickSeries, {
    upColor: palette.ink,
    downColor: palette.background,
    borderUpColor: palette.ink,
    borderDownColor: palette.dim,
    wickUpColor: palette.ink,
    wickDownColor: palette.dim,
    priceLineVisible: false,
    lastValueVisible: false,
  });
  const data: CandlestickData<UTCTimestamp>[] = fixture.candles.map((candle) => ({
    time: asTimestamp(candle.time),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  }));
  series.setData(data);

  const overlay = new TeachingOverlayPrimitive(palette);
  series.attachPrimitive(overlay);
  const markers = createSeriesMarkers(series, []);
  return { chart, markers, overlay, palette, series };
}

function renderExplanation(
  elements: VisualLabElements,
  fixture: TeachingFixture,
  presentation: TeachingPresentation,
): void {
  const { reconciliation, step } = presentation;
  elements.stepNumber.textContent = presentation.stepLabel;
  elements.stepTitle.textContent = step.title.toUpperCase();
  elements.stepSummary.textContent = step.summary;
  elements.chartTitle.textContent = step.title.toUpperCase();
  elements.detector.textContent = presentation.detector;
  elements.governed.textContent = presentation.governed;
  elements.takeaway.textContent = presentation.takeaway;

  elements.reconciliation.dataset["state"] = reconciliation;
  elements.reconciliation.textContent = `RECONCILIATION / ${reconciliation.toUpperCase()}`;
  if (elements.stepStatus.textContent !== presentation.status) {
    elements.stepStatus.textContent = presentation.status;
  }
  elements.chart.setAttribute(
    "aria-label",
    `${fixture.story.market} ${fixture.story.timeframe} candlestick example. Step ${step.number}: ${step.title}. Reconciliation ${reconciliation}.`,
  );

  for (const button of elements.stepButtons) {
    const item = presentation.navigation.find(
      (candidate) => candidate.number === Number(button.dataset["step"]),
    );
    const active = item?.active === true;
    if (active) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  elements.previous.disabled = step.number === 1;
  elements.next.disabled = step.number === fixture.steps.length;

  elements.definitionLinks.replaceChildren(
    ...presentation.definitionPaths.map((path) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `${fixture.provenance.canonicalRepository}/${path}`;
      link.rel = "noreferrer";
      link.textContent = definitionLabel(path);
      item.append(link);
      return item;
    }),
  );

  const activeButton = elements.stepButtons.find(
    (button) => Number(button.dataset["step"]) === step.number,
  );
  const stepList = activeButton?.closest<HTMLElement>(".vl-step-list");
  if (activeButton && stepList && stepList.scrollWidth > stepList.clientWidth) {
    stepList.scrollLeft = Math.max(
      0,
      activeButton.offsetLeft - (stepList.clientWidth - activeButton.offsetWidth) / 2,
    );
  }
}

function renderChartStep(
  controller: ChartController,
  step: TeachingStep,
  evidence: readonly TeachingEvidence[],
): void {
  const annotations = evidence.flatMap((item) => item.annotations);
  const markers = evidence
    .flatMap((item) => item.markers)
    .sort((left, right) => left.time - right.time)
    .map((marker) =>
      toSeriesMarker(
        marker,
        controller.palette,
        window.matchMedia("(max-width: 520px)").matches,
      ),
    );
  controller.overlay.setAnnotations(annotations);
  controller.markers.setMarkers(markers);
  controller.chart.timeScale().setVisibleRange({
    from: asTimestamp(step.range.fromTime),
    to: asTimestamp(step.range.toTime),
  });
}

function renderDataTable(
  elements: VisualLabElements,
  fixture: TeachingFixture,
  step: TeachingStep,
): void {
  const candles = fixture.candles.filter(
    (candle) => candle.time >= step.range.fromTime && candle.time <= step.range.toTime,
  );
  const rows = candles.map((candle) => {
    const row = document.createElement("tr");
    const values = [
      formatNewYorkDateTime(asTimestamp(candle.time)),
      candle.open.toFixed(5),
      candle.high.toFixed(5),
      candle.low.toFixed(5),
      candle.close.toFixed(5),
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  elements.dataTableBody.replaceChildren(...rows);
  elements.dataCaption.textContent = `${fixture.story.market} ${fixture.story.timeframe}. Step ${step.number}: ${step.title}. ${candles.length} candles in the active teaching range.`;
}

function animatePageEntrance(): void {
  if (REDUCED_MOTION.matches) return;
  const sections = document.querySelectorAll<HTMLElement>(
    ".vl-masthead, .vl-intro, .vl-workbench",
  );
  sections.forEach((section, index) => {
    animate(
      section,
      { opacity: [0, 1], transform: ["translateY(14px)", "translateY(0)"] },
      { duration: 0.28, ease: "easeOut", delay: index * 0.035 },
    );
  });
}

function animateStepChange(elements: VisualLabElements, direction: 1 | -1): void {
  if (REDUCED_MOTION.matches) return;
  for (const animation of activeStepAnimations) animation.stop();
  const offset = direction > 0 ? "translateX(10px)" : "translateX(-10px)";
  activeStepAnimations = [elements.chartTitle, elements.explainer].map(
    (element, index) =>
      animate(
      element,
      { opacity: [0.68, 1], transform: [offset, "translateX(0)"] },
      { duration: 0.18, ease: "easeOut", delay: index * 0.025 },
      ),
  );
}

function readChartPalette(): ChartPalette {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string): string => {
    const value = styles.getPropertyValue(name).trim();
    if (!value) throw new Error(`missing chart color token ${name}`);
    return value;
  };
  return {
    background: read("--neo-panel"),
    ink: read("--neo-ink"),
    dim: read("--neo-dim"),
    rule: read("--neo-rule"),
    grid: read("--neo-rule-soft"),
    signal: read("--neo-signal"),
  };
}

function toSeriesMarker(
  marker: TeachingMarker,
  palette: ChartPalette,
  compact: boolean,
): SeriesMarker<Time> {
  return {
    time: asTimestamp(marker.time),
    position: marker.position,
    shape: marker.shape,
    color: toneColor(marker.tone, palette),
    text: compact ? compactChartLabel(marker.text) : marker.text,
    size: marker.tone === "signal" ? 1.25 : 1,
  };
}

function compactChartLabel(label: string): string {
  const replacements: Readonly<Record<string, string>> = {
    "SWING HIGH": "SH",
    "SWING LOW": "SL",
    "SWING LOW / BOS LEVEL": "BOS LEVEL",
    "CLOSE BREAK / BOS": "BOS CLOSE",
    "RAW DETECTOR LEVEL": "RAW LEVEL",
    "CLOSE-BACK SWEEP": "SWEEP",
    DISPLACEMENT: "DISP.",
    MITIGATION: "MIT.",
  };
  return replacements[label] ?? label;
}

function collectElements(): VisualLabElements {
  return {
    app: requireElement("visual-lab-app"),
    chart: requireElement("vl-chart"),
    chartFallback: requireElement("vl-chart-fallback"),
    chartTitle: requireElement("vl-chart-title"),
    dataCaption: requireElement("vl-data-caption"),
    dataTableBody: requireElement("vl-data-body"),
    definitionLinks: requireElement("vl-definition-links"),
    detector: requireElement("vl-detector"),
    explainer: requireElement("vl-explainer"),
    governed: requireElement("vl-governed"),
    next: requireButton("vl-next"),
    previous: requireButton("vl-previous"),
    reconciliation: requireElement("vl-reconciliation"),
    stepButtons: [...document.querySelectorAll<HTMLButtonElement>("[data-step]")],
    stepNumber: requireElement("vl-step-number"),
    stepSummary: requireElement("vl-step-summary"),
    stepStatus: requireElement("vl-step-status"),
    stepTitle: requireElement("vl-step-title"),
    systemStatus: requireElement("vl-system-status"),
    takeaway: requireElement("vl-takeaway"),
  };
}

async function hydrateGraphStatus(element: HTMLElement): Promise<void> {
  try {
    const response = await fetch("/api/status?soft=1", {
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new Error("status unavailable");
    const status = (await response.json()) as Record<string, unknown>;
    const compatible = status["compatible"] === true;
    const unavailable = status["status"] === "unavailable";
    let presentation: { readonly state: string; readonly label: string };
    if (compatible) {
      presentation = {
        state: "nominal",
        label: `SYSTEM LINK / NOMINAL / ${formatInteger(status["nodeCount"])} ENTITIES`,
      };
    } else if (unavailable) {
      presentation = { state: "offline", label: "SYSTEM LINK / UNAVAILABLE" };
    } else {
      presentation = { state: "degraded", label: "SYSTEM LINK / VERSION DRIFT" };
    }
    element.dataset["state"] = presentation.state;
    element.textContent = presentation.label;
  } catch {
    element.dataset["state"] = "offline";
    element.textContent = "SYSTEM LINK / UNAVAILABLE";
  }
}

function initialStepIndex(steps: readonly TeachingStep[]): number {
  const value = new URL(window.location.href).searchParams.get("step");
  return (
    resolveTeachingStepSelection({ steps }, value) - 1
  );
}

function updateUrl(
  fixture: TeachingFixture,
  step: TeachingStep,
  mode: "none" | "push" | "replace",
): void {
  if (mode === "none") return;
  const url = new URL(window.location.href);
  url.searchParams.set("story", fixture.story.id);
  url.searchParams.set("step", String(step.number));
  const state = { story: fixture.story.id, step: step.number };
  if (mode === "push") window.history.pushState(state, "", url);
  else window.history.replaceState(state, "", url);
}

function definitionLabel(path: string): string {
  const filename = path.split("/").at(-1) ?? path;
  return filename.replace(/\.md$/, "").replaceAll("-", " ").toUpperCase();
}

function formatNewYorkTime(time: Time): string {
  return NEW_YORK_TIME_FORMATTER.format(timeToDate(time));
}

function formatNewYorkDateTime(time: Time): string {
  return NEW_YORK_DATE_TIME_FORMATTER.format(timeToDate(time));
}

function timeToDate(time: Time): Date {
  if (typeof time === "number") return new Date(time * 1000);
  if (typeof time === "string") return new Date(`${time}T00:00:00Z`);
  return new Date(Date.UTC(time.year, time.month - 1, time.day));
}

function drawLabel(
  context: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  tone: AnnotationTone,
  horizontalRatio: number,
  verticalRatio: number,
  palette: ChartPalette,
): void {
  context.save();
  context.setLineDash([]);
  context.fillStyle = toneColor(tone, palette);
  context.font = `${Math.max(10, 10 * verticalRatio)}px ui-monospace, "SFMono-Regular", Consolas, monospace`;
  context.textBaseline = "alphabetic";
  context.fillText(label, x, y);
  context.restore();
}

function toneColor(tone: AnnotationTone, palette: ChartPalette): string {
  if (tone === "signal") return palette.signal;
  if (tone === "muted") return palette.dim;
  return palette.ink;
}

function asTimestamp(time: number): UTCTimestamp {
  return time as UTCTimestamp;
}

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`missing interface element #${id}`);
  return element;
}

function requireButton(id: string): HTMLButtonElement {
  const element = requireElement(id);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`#${id} must be a button`);
  return element;
}

function formatInteger(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value)
    ? INTEGER_FORMATTER.format(value)
    : "—";
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
