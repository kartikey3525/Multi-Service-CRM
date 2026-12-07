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
  calculateCommissionPaise,
  chooseCommissionRule,
  type CommissionRuleCandidate,
} from './commission-engine';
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
    const existing = await this.rules.findEntry(actor, orderId, session);
    if (existing) return existing;
    const approvedAt = order.approvedAt ?? order.createdAt;
    const partner = await this.partners.findTierForOrder(actor, order.partnerId, session);
    const candidates = await this.rules.findRules(
      actor,
      { serviceId: order.serviceId, partnerId: order.partnerId },
      session,
    );
    const rule = chooseCommissionRule(
      candidates.map((candidate): CommissionRuleCandidate => ({
        id: String(candidate._id),
        ...(candidate.serviceId ? { serviceId: String(candidate.serviceId) } : {}),
        ...(candidate.partnerId ? { partnerId: String(candidate.partnerId) } : {}),
        ...(candidate.tier ? { tier: candidate.tier } : {}),
        ...(candidate.approvedAt ? { approvedAt: candidate.approvedAt } : {}),
        effectiveFrom: candidate.effectiveFrom,
        ...(candidate.effectiveTo ? { effectiveTo: candidate.effectiveTo } : {}),
        ...(candidate.rateBps !== undefined ? { rateBps: candidate.rateBps } : {}),
        ...(candidate.flatPaise !== undefined ? { flatPaise: candidate.flatPaise } : {}),
        version: candidate.version,
        active: candidate.active,
      })),
      {
        serviceId: String(order.serviceId),
        partnerId: String(order.partnerId),
        ...(partner?.tier ? { tier: partner.tier } : {}),
        at: approvedAt,
      },
    );
    const amount =
      rule?.flatPaise !== undefined
        ? rule.flatPaise
        : rule?.rateBps !== undefined
          ? calculateCommissionPaise(amountPaise, rule.rateBps)
          : 0;
    if (amount === 0)
      return { amountPaise: 0, ruleId: rule ? String(rule.id) : null, replayed: false };
    let entry: CommissionEntryRecord;
    try {
      entry = await this.rules.createEntry(
        actor,
        {
          walletId,
          partnerId: order.partnerId,
          orderId,
          type: 'commission',
          direction: 'credit',
          amountPaise: amount,
          sourcePaise: amountPaise,
          ...(rule?.rateBps !== undefined ? { rateBps: rule.rateBps } : {}),
          ...(rule?.flatPaise !== undefined ? { flatPaise: rule.flatPaise } : {}),
          ...(rule
            ? { ruleId: new Types.ObjectId(rule.id), ruleVersion: rule.version }
            : { ruleVersion: 0 }),
          idempotencyKey: `order-commission:${orderId.toHexString()}`,
          createdBy: new Types.ObjectId(actor.userId),
        },
        session,
      );
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        const replay = await this.rules.findEntry(actor, orderId, session);
        if (replay)
          return {
            commissionId: String(replay._id),
            amountPaise: replay.amountPaise,
            ruleId: replay.ruleId ? String(replay.ruleId) : null,
            replayed: true,
          };
      }
      throw error;
    }
    const wallet = await this.wallets.creditCommission(
      actor,
      order.partnerId,
      walletId,
      amount,
      session,
    );
    if (!wallet) throw new ConflictException('Commission wallet credit failed.');
    await this.ledger.appendCommissionCredit(
      actor,
      {
        partnerId: order.partnerId,
        walletId,
        type: 'commission',
        direction: 'credit',
        amountPaise: amount,
        balanceAfterPaise: wallet.balancePaise,
        referenceType: 'commission',
        referenceId: orderId,
        idempotencyKey: `order-commission:${orderId.toHexString()}`,
        description: `Commission for order ${orderId.toHexString()}`,
        createdBy: new Types.ObjectId(actor.userId),
        sourcePaise: amountPaise,
        ...(rule
          ? { ruleId: new Types.ObjectId(rule.id), ruleVersion: rule.version }
          : { ruleVersion: 0 }),
      },
      session,
    );
    return {
      commissionId: String(entry._id),
      amountPaise: amount,
      ruleId: rule ? String(rule.id) : null,
      replayed: false,
    };
  }
}
