import { BadRequestException, Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { ReportsService } from './reports.service';
type R = Request & { actor?: Actor };
@Controller('v1/admin/reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}
  @Get() @RequirePermission(Permission.reportsRead, 'admin') dashboard(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.dashboard(req.actor);
  }
  @Get('orders-by-status') @RequirePermission(Permission.reportsRead, 'admin') async byStatus(
    @Query() query: Record<string, unknown>,
    @Req() req: R,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.service.byStatus(req.actor, query);
    if (String(query.format ?? '') === 'csv') {
      res.type('text/csv');
      res.setHeader('content-disposition', 'attachment; filename="orders-by-status.csv"');
      return result.csv;
    }
    return { rows: result.rows };
  }
}
