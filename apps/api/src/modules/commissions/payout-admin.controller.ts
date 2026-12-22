import { BadRequestException, Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { PayoutAdminService } from './payout-admin.service';
type R = Request & { actor?: Actor };
@Controller('v1/admin/payouts')
export class PayoutAdminController {
  constructor(private readonly service: PayoutAdminService) {}
  @Get('requests') @RequirePermission(Permission.payoutsManage, 'admin') list(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.list(req.actor);
  }
  @Post('batches') @RequirePermission(Permission.payoutsManage, 'admin') create(
    @Req() req: R,
    @Body() body: unknown,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.createBatch(req.actor, body);
  }
  @Get('batches/:id/csv') @RequirePermission(Permission.payoutsManage, 'admin') csv(
    @Req() req: R,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service
      .csv(req.actor, id)
      .then((result) =>
        res
          .type('text/csv')
          .setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
          .send(result.csv),
      );
  }
  @Post('batches/:id/pay') @RequirePermission(Permission.payoutsManage, 'admin') pay(
    @Req() req: R,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.pay(req.actor, id, body);
  }
}
