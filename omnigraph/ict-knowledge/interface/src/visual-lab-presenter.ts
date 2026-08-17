import type {
  ReconciliationState,
  TeachingEvidence,
  TeachingFixture,
  TeachingStep,
} from "./visual-lab-contract.js";

export const DEFAULT_TEACHING_STEP = 3;

export interface TeachingStepNavigation {
  readonly number: number;
  readonly shortTitle: string;
  readonly title: string;
  readonly active: boolean;
}

export interface TeachingPresentation {
  readonly step: TeachingStep;
  readonly evidence: readonly TeachingEvidence[];
  readonly reconciliation: ReconciliationState;
  readonly detector: string;
  readonly governed: string;
  readonly takeaway: string;
  readonly definitionPaths: readonly string[];
  readonly navigation: readonly TeachingStepNavigation[];
  readonly stepLabel: string;
  readonly status: string;
}

export function createTeachingPresentation(
  fixture: TeachingFixture,
  requestedStep: number = DEFAULT_TEACHING_STEP,
): TeachingPresentation {
  const stepNumber = normalizeTeachingStep(requestedStep, fixture.steps.length);
  const step = fixture.steps[stepNumber - 1];
  if (!step) throw new Error("teaching fixture has no selectable steps");

  const evidenceById = new Map(fixture.evidence.map((item) => [item.id, item]));
  const evidence = step.evidenceIds.flatMap((id) => {
    const item = evidenceById.get(id);
    return item ? [item] : [];
  });
  const reconciliation = combineReconciliation(evidence);
  const definitionPaths = [...new Set(evidence.flatMap((item) => item.definitionPaths))];
  const stepLabel = `${String(step.number).padStart(2, "0")} / ${String(fixture.steps.length).padStart(2, "0")}`;

  return {
    step,
    evidence,
    reconciliation,
    detector: evidence.map((item) => item.detector).join("\n\n"),
    governed: evidence.map((item) => item.governed).join("\n\n"),
    takeaway: evidence.map((item) => item.takeaway).join(" "),
    definitionPaths,
    navigation: fixture.steps.map((item) => ({
      number: item.number,
      shortTitle: item.shortTitle,
      title: item.title,
      active: item.number === step.number,
    })),
    stepLabel,
    status: `Step ${step.number} of ${fixture.steps.length}: ${step.title}. Reconciliation ${reconciliation}.`,
  };
}

export function normalizeTeachingStep(requestedStep: number, totalSteps: number): number {
  const fallback = Math.min(DEFAULT_TEACHING_STEP, totalSteps);
  if (
    !Number.isInteger(requestedStep) ||
    requestedStep < 1 ||
    requestedStep > totalSteps
  ) {
    return fallback;
  }
  return requestedStep;
}

export function resolveTeachingStepSelection(
  fixture: Pick<TeachingFixture, "steps">,
  selection: string | null | undefined,
): number {
  if (selection) {
    const numeric = Number(selection);
    if (Number.isInteger(numeric) && numeric >= 1 && numeric <= fixture.steps.length) {
      return numeric;
    }
    const slug = fixture.steps.find((step) => step.slug === selection);
    if (slug) return slug.number;
  }
  return normalizeTeachingStep(Number.NaN, fixture.steps.length);
}

export function combineReconciliation(
  evidence: readonly TeachingEvidence[],
): ReconciliationState {
  if (evidence.some((item) => item.reconciliation === "divergent")) return "divergent";
  if (evidence.some((item) => item.reconciliation === "partial")) return "partial";
  return "aligned";
}
