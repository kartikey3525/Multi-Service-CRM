import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import mongoose from 'mongoose';
import { Public } from './modules/identity/identity.decorator';
import { RequestMetrics, type RequestMetricSnapshot } from './common/request-metrics';

@Controller('health')
export class HealthController {
  constructor(private readonly metrics: RequestMetrics) {}
  @Get()
  @Public()
  getHealth(): { status: 'ok' } {
    if (mongoose.connection.readyState !== 1) {
      throw new ServiceUnavailableException('Service is not ready.');
    }
    return { status: 'ok' };
  }

  @Get('metrics')
  @Public()
  getMetrics(): RequestMetricSnapshot {
    return this.metrics.read();
  }
}
