import { Inject, Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestMetrics } from './request-metrics';

@Injectable()
export class StructuredLoggerMiddleware {
  private readonly logger = new Logger('http');
  constructor(@Inject(RequestMetrics) private readonly metrics: RequestMetrics) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const startedAt = Date.now();
    response.once('finish', () => {
      const record = {
        level: 'info',
        message: 'http_request',
        requestId: response.locals.requestId,
        method: request.method,
        path: request.path,
        statusCode: response.statusCode,
        durationMs: Date.now() - startedAt,
      };
      this.metrics.record(response.statusCode);
      this.logger.log(JSON.stringify(record));
      if (response.statusCode >= 500)
        this.logger.error(
          JSON.stringify({
            level: 'alert',
            message: 'http_failure_alert',
            requestId: response.locals.requestId,
            statusCode: response.statusCode,
            path: request.path,
          }),
        );
    });
    next();
  }
}
