import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { scopeToActor, type Actor } from '../../common/actor';
import { LeadModel } from './models';
import { ReminderModel } from './models';
import { currentCalendarWeek, normalizeFunnelCounts } from './dashboard.rules';

@Injectable()
export class DashboardRepository {
  private require(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.leadsRead)) {
      throw new ForbiddenException('Dashboard permission is required.');
    }
  }

  async widgets(actor: Actor) {
    this.require(actor);
    const { start, end } = currentCalendarWeek();
    const [rows, dueThisWeek] = await Promise.all([
      LeadModel.aggregate([
        { $match: scopeToActor(actor, {}, 'partnerId') },
        { $group: { _id: '$stage', count: { $sum: 1 } } },
      ]),
      ReminderModel.countDocuments(
        scopeToActor(actor, { status: 'open', dueAt: { $gte: start, $lt: end } }, 'partnerId'),
      ),
    ]);
    return {
      funnel: normalizeFunnelCounts(rows),
      dueThisWeek,
      week: { start: start.toISOString(), end: end.toISOString() },
    };
  }
}
