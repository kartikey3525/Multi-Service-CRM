import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission, type BillingPaymentInstructions } from '@franchise-crm/shared';
import type { ClientSession, Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { EmailOutboxModel } from '../identity/models';
import { BillingPaymentInstructionsModel } from './models';

const INSTRUCTIONS_ID = 'payment_instructions';

@Injectable()
export class PaymentInstructionsRepository {
  async find(actor: Actor, session?: ClientSession) {
    this.requireFinance(actor);
    let query = BillingPaymentInstructionsModel.findById(INSTRUCTIONS_ID);
    if (session) query = query.session(session);
    return query.lean();
  }

  async save(
    actor: Actor,
    instructions: BillingPaymentInstructions,
    updatedBy: Types.ObjectId,
    session: ClientSession,
  ) {
    this.requireFinance(actor);
    return BillingPaymentInstructionsModel.findByIdAndUpdate(
      INSTRUCTIONS_ID,
      { $set: { ...instructions, updatedBy } },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
        session,
        setDefaultsOnInsert: true,
      },
    ).lean();
  }

  async enqueuePaymentInstructions(
    actor: Actor,
    email: string,
    variables: Record<string, string>,
    session: ClientSession,
  ): Promise<void> {
    this.requireFinance(actor);
    await EmailOutboxModel.create(
      [
        {
          to: email,
          template: 'plan_invoice_payment_instructions',
          variables,
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }

  private requireFinance(actor: Actor): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.invoicesIssue))
      throw new ForbiddenException('Invoice issue permission is required.');
  }
}
