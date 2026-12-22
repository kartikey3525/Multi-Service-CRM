import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { OrderModel } from '../orders/models';
import { scopeToActor, type Actor } from '../../common/actor';
import { PartnersRepository } from '../partners/partners.repository';
@Injectable()
export class ReportsRepository {
  constructor(private readonly partners: PartnersRepository) {}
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
  async dashboard(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.reportsRead))
      throw new ForbiddenException('Report permission is required.');
    const [summaryRows, statusRows, partnerRows] = await Promise.all([
      OrderModel.aggregate([
        { $match: scopeToActor(actor, {}, 'partnerId') },
        {
          $group: {
            _id: null,
            orderCount: { $sum: 1 },
            grossOrderValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
            completedOrderCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            partnerIds: { $addToSet: '$partnerId' },
          },
        },
      ]),
      OrderModel.aggregate([
        { $match: scopeToActor(actor, {}, 'partnerId') },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            grossValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      OrderModel.aggregate([
        { $match: scopeToActor(actor, {}, 'partnerId') },
        {
          $group: {
            _id: '$partnerId',
            orderCount: { $sum: 1 },
            completedOrderCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            grossValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
          },
        },
        { $sort: { orderCount: -1, _id: 1 } },
        { $limit: 500 },
      ]),
    ]);
    const summaries = await this.partners.listOrderQueueSummaries(
      actor,
      partnerRows.map((row) => row._id),
    );
    const names = new Map(summaries.map((row) => [String(row._id), row.businessName]));
    const summary = summaryRows[0] ?? {
      orderCount: 0,
      grossOrderValuePaise: 0,
      completedOrderCount: 0,
    };
    return {
      generatedAt: new Date().toISOString(),
      summary: {
        orderCount: Number(summary.orderCount),
        grossOrderValuePaise: Number(summary.grossOrderValuePaise),
        completedOrderCount: Number(summary.completedOrderCount),
        partnerCount: partnerRows.length,
        activePartnerCount: summaries.length,
      },
      ordersByStatus: statusRows.map((row) => ({
        status: String(row._id),
        count: Number(row.count),
        grossValuePaise: Number(row.grossValuePaise),
      })),
      partnerActivity: partnerRows.map((row) => ({
        businessName: names.get(String(row._id)) ?? 'Unavailable',
        orderCount: Number(row.orderCount),
        completedOrderCount: Number(row.completedOrderCount),
        grossValuePaise: Number(row.grossValuePaise),
      })),
    };
  }
}
