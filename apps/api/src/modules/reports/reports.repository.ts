import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { OrderModel } from '../orders/models';
import { scopeToActor, type Actor } from '../../common/actor';
@Injectable()
export class ReportsRepository {
  async byStatus(actor: Actor, range: { from?: Date | undefined; to?: Date | undefined }) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.reportsRead))
      throw new ForbiddenException('Report permission is required.');
    const match: Record<string, unknown> = {};
    if (range.from || range.to)
      match.createdAt = {
        ...(range.from ? { $gte: range.from } : {}),
        ...(range.to ? { $lt: range.to } : {}),
      };
    const rows = await OrderModel.aggregate([
      { $match: scopeToActor(actor, match, 'partnerId') },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalPaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    return rows.map((row) => ({
      status: String(row._id),
      count: Number(row.count),
      totalPaise: Number(row.totalPaise),
    }));
  }
}
