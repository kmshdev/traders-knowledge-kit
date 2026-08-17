import type { GraphStatus } from "./client.js";

export interface UnavailableGraphStatus {
  readonly status: "unavailable";
  readonly compatible: false;
  readonly graphId: string;
}

export type GraphAvailability = GraphStatus | UnavailableGraphStatus;

interface CachedAvailability {
  readonly value: GraphAvailability;
  readonly expiresAt: number;
}

export class GraphAvailabilityGate {
  private cached: CachedAvailability | undefined;
  private inFlight: Promise<GraphAvailability> | undefined;

  public constructor(
    private readonly graphId: string,
    private readonly probe: () => Promise<GraphStatus>,
    private readonly now: () => number = Date.now,
    private readonly nominalTtlMs = 5_000,
    private readonly degradedTtlMs = 2_000,
  ) {}

  public read(force = false): Promise<GraphAvailability> {
    const timestamp = this.now();
    if (!force && this.cached && this.cached.expiresAt > timestamp) {
      return Promise.resolve(this.cached.value);
    }
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.runProbe().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  public recordUnavailable(): void {
    this.cached = {
      value: {
        status: "unavailable",
        compatible: false,
        graphId: this.graphId,
      },
      expiresAt: this.now() + this.degradedTtlMs,
    };
  }

  private async runProbe(): Promise<GraphAvailability> {
    let value: GraphAvailability;
    try {
      value = await this.probe();
    } catch {
      value = {
        status: "unavailable",
        compatible: false,
        graphId: this.graphId,
      };
    }
    const ttl = value.compatible ? this.nominalTtlMs : this.degradedTtlMs;
    this.cached = { value, expiresAt: this.now() + ttl };
    return value;
  }
}

export function isGraphAvailable(
  availability: GraphAvailability,
): availability is GraphStatus {
  return availability.compatible;
}
