import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { CommissionPartnerService } from './commission-partner.service';

type RequestWithActor = Request & { actor?: Actor };

@Controller('v1/partner/commissions')
export class CommissionPartnerController {
  constructor(private readonly service: CommissionPartnerService) {}

  @Get('annual.csv')
  @RequirePermission(Permission.commissionsRead, 'partner')
  async annual(
    @Req() request: RequestWithActor,
    @Query('year') year: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const csv = await this.service.annualCsv(request.actor as Actor, request, year);
    response.type('text/csv');
    response.setHeader('content-disposition', `attachment; filename="commission-FY${year}.csv"`);
    return csv;
  }

  @Get()
  @RequirePermission(Permission.commissionsRead, 'partner')
  own(@Req() request: RequestWithActor, @Query() query: Record<string, unknown>) {
    return this.service.own(request.actor as Actor, query);
  }

  @Get('downline')
  @RequirePermission(Permission.commissionsRead, 'partner')
  downline(@Req() request: RequestWithActor, @Query() query: Record<string, unknown>) {
    return this.service.downline(request.actor as Actor, query);
  }
}
