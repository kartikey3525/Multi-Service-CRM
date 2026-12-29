import { Injectable } from '@nestjs/common';

export type RequestMetricSnapshot = {
  requests: number;
  status2xx: number;
  status3xx: number;
  status4xx: number;
  status5xx: number;
};

@Injectable()
export class RequestMetrics {
  private snapshot: RequestMetricSnapshot = {
    requests: 0,
    status2xx: 0,
    status3xx: 0,
    status4xx: 0,
    status5xx: 0,
  };
  record(statusCode: number): void {
    this.snapshot.requests += 1;
    const bucket = `status${Math.floor(statusCode / 100)}xx` as keyof RequestMetricSnapshot;
    if (bucket in this.snapshot) this.snapshot[bucket] += 1;
  }
  read(): RequestMetricSnapshot {
    return { ...this.snapshot };
  }
  reset(): void {
    this.snapshot = { requests: 0, status2xx: 0, status3xx: 0, status4xx: 0, status5xx: 0 };
  }
}
