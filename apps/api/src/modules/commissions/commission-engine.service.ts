import { ConflictException, Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { LedgerRepository } from '../wallet/ledger.repository';
import { WalletRepository } from '../wallet/wallet.repository';
import { PartnersRepository } from '../partners/partners.repository';
import type { OrderRecord } from '../orders/models';
import { CommissionEngineRepository } from './commission-engine.repository';
import type { CommissionEntryRecord } from './commission.models';
import {
  calculateResolvedCommissionPaise,
  resolveCommissionRule,
  type ResolutionRule,
} from './commission-resolution';
import type { CompletionCommission } from '../orders/completion-commission';

@Injectable()
export class CommissionEngineService implements CompletionCommission {
  constructor(
    private readonly rules: CommissionEngineRepository,
    private readonly wallets: WalletRepository,
    private readonly ledger: LedgerRepository,
    private readonly partners: PartnersRepository,
  ) {}

  async creditForCompletion(
    actor: Actor,
    order: Readonly<OrderRecord>,
    amountPaise: number,
    session: ClientSession,
    walletId?: Types.ObjectId,
  ) {
    if (!walletId) throw new ConflictException('Commission wallet is unavailable.');
    const orderId = new Types.ObjectId(order._id);
    const approvedAt = order.approvedAt ?? order.createdAt;
    const partner = await this.partners.findTierForOrder(actor, order.partnerId, session);
    const uplines = await this.partners.listCommissionUplines(actor, order.partnerId, session);
    const targets = [
      { partnerId: order.partnerId, tier: partner?.tier, level: 0, walletId },
      ...(
        await Promise.all(
          uplines.map(async (upline) => ({
            ...upline,
            wallet: await this.wallets.findCommissionWallet(actor, upline.partnerId, session),
          })),
        )
      ).flatMap((target) => (target.wallet ? [{ ...target, walletId: target.wallet._id }] : [])),
    ];
    const candidates = await this.rules.findRules(
      actor,
      { serviceId: order.serviceId, partnerId: order.partnerId },
      session,
    );
    let totalPaise = 0;
    let replayedOnly = true;
    for (const target of targets) {
      const rule = resolveCommissionRule(
        candidates.map((candidate): ResolutionRule => ({
          id: String(candidate._id),
          ...(candidate.serviceId ? { serviceId: String(candidate.serviceId) } : {}),
          ...(candidate.planId ? { planId: String(candidate.planId) } : {}),
          ...(candidate.partnerId ? { partnerId: String(candidate.partnerId) } : {}),
          ...(candidate.tier ? { tier: candidate.tier } : {}),
          priority: candidate.priority,
          validFrom: candidate.effectiveFrom,
          ...(candidate.effectiveTo ? { validTo: candidate.effectiveTo } : {}),
          createdAt: candidate.createdAt ?? candidate.approvedAt ?? candidate.effectiveFrom,
          version: candidate.version,
          active: candidate.active,
          ...(candidate.rateBps !== undefined
            ? { rateBps: candidate.rateBps, type: 'percentage' }
            : {}),
          ...(candidate.flatPaise !== undefined
            ? { flatPaise: candidate.flatPaise, type: 'flat' }
            : {}),
        })),
        {
          serviceId: String(order.serviceId),
          partnerId: String(target.partnerId),
          ...(target.tier ? { tier: target.tier } : {}),
          at: approvedAt,
        },
      );
      if (!rule) continue;
      const amount = calculateResolvedCommissionPaise(
        amountPaise,
        rule.rateBps,
        rule.type ?? 'flat',
        rule.flatPaise,
      );
      if (amount === 0) continue;
      const idempotencyKey =
        target.level === 0
          ? `order-commission:${orderId.toHexString()}`
          : `commission:${orderId.toHexString()}:${target.partnerId.toHexString()}:${target.level}`;
      const existing = await this.rules.findEntry(actor, orderId, session, target.partnerId);
      if (existing) {
        totalPaise += existing.amountPaise;
        continue;
      }
      let entry: CommissionEntryRecord;
      try {
        entry = await this.rules.createEntry(
          actor,
          {
            walletId: target.walletId,
            partnerId: target.partnerId,
            orderId,
            type: 'commission',
            direction: 'credit',
            amountPaise: amount,
            sourcePaise: amountPaise,
            ...(rule.rateBps !== undefined ? { rateBps: rule.rateBps } : {}),
            ...(rule.flatPaise !== undefined ? { flatPaise: rule.flatPaise } : {}),
            ruleId: new Types.ObjectId(rule.id),
            ruleVersion: rule.version ?? 0,
            idempotencyKey,
            createdBy: new Types.ObjectId(actor.userId),
          },
          session,
        );
      } catch (error) {
        if ((error as { code?: number })?.code === 11000) continue;
        throw error;
      }
      replayedOnly = false;
      const wallet = await this.wallets.creditCommission(
        actor,
        target.partnerId,
        target.walletId,
        amount,
        session,
      );
      if (!wallet) throw new ConflictException('Commission wallet credit failed.');
      await this.ledger.appendCommissionCredit(
        actor,
        {
          partnerId: target.partnerId,
          walletId: target.walletId,
          type: 'commission',
          direction: 'credit',
          amountPaise: amount,
          balanceAfterPaise: wallet.balancePaise,
          referenceType: 'commission',
          referenceId: orderId,
          idempotencyKey,
          description: `Commission for order ${orderId.toHexString()}`,
          createdBy: new Types.ObjectId(actor.userId),
          sourcePaise: amountPaise,
          ruleId: new Types.ObjectId(rule.id),
          ruleVersion: rule.version ?? 0,
        },
        session,
      );
      totalPaise += entry.amountPaise;
    }
    return { amountPaise: totalPaise, ...(replayedOnly ? {} : { replayed: false }) };
  }
}
