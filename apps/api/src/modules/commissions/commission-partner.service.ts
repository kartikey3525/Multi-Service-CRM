import { Injectable } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { PartnersRepository } from '../partners/partners.repository';
import { CommissionFoundationRepository } from './commission-foundation.repository';
import { parseCommissionQuery, toSafeCommissionItem } from './commission-views';

@Injectable()
export class CommissionPartnerService {
  constructor(
    private readonly commissions: CommissionFoundationRepository,
    private readonly partners: PartnersRepository,
  ) {}

  async own(actor: Actor, query: Record<string, unknown>) {
    const options = parseCommissionQuery(query);
    const result = await this.commissions.listCommissions(actor, options);
    const items = result.items.map((entry) => toSafeCommissionItem(entry, 0));
    const earnedPaise = items.reduce((sum, item) => sum + item.amountPaise, 0);
    return {
      ...result,
      items,
      summary: {
        earnedPaise,
        payablePaise: earnedPaise,
        committedPayoutPaise: 0,
        minimumPayoutPaise: 0,
      },
    };
  }

  async downline(actor: Actor, query: Record<string, unknown>) {
    const options = parseCommissionQuery(query);
    const result = await this.commissions.listDownlineCommissions(actor, options);
    const summaries = await this.partners.listCommissionPartnerSummaries(
      actor,
      result.items.map((entry) => entry.partnerId),
    );
    const byId = new Map(summaries.map((summary) => [String(summary._id), summary]));
    const ownIndex = actor.partnerPath?.indexOf(actor.partnerId ?? '') ?? -1;
    return {
      ...result,
      items: result.items.map((entry) => ({
        ...toSafeCommissionItem(
          entry,
          Math.max(
            1,
            (actor.partnerPath?.indexOf(String(entry.partnerId)) ?? ownIndex + 1) - ownIndex,
          ),
        ),
        partnerCode: byId.get(String(entry.partnerId))?.code ?? '—',
        businessName: byId.get(String(entry.partnerId))?.businessName ?? '—',
      })),
    };
  }
}
