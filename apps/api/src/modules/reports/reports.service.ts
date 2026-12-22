import { Injectable } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { ReportsRepository } from './reports.repository';
import { parseReportRange, reportCsv } from './report.rules';
@Injectable()
export class ReportsService {
  constructor(private readonly repo: ReportsRepository) {}
  async byStatus(actor: Actor, query: Record<string, unknown>) {
    const rows = await this.repo.byStatus(actor, parseReportRange(query));
    return { rows, csv: reportCsv(rows) };
  }
  dashboard(actor: Actor) {
    return this.repo.dashboard(actor);
  }
}
