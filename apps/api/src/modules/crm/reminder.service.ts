import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { normalizeDeliveryKey, parseFutureDueDate } from './reminder.rules';
import { ReminderRepository } from './reminder.repository';

const createInput = z
  .object({
    title: z.string().trim().min(1).max(200),
    dueAt: z.string(),
    deliveryKey: z.string().trim().min(1).max(160),
  })
  .strict();

@Injectable()
export class ReminderService {
  constructor(private readonly reminders: ReminderRepository) {}
  list(actor: Actor) {
    return this.reminders.list(actor);
  }

  async create(actor: Actor, customerId: string, body: unknown) {
    const parsed = createInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Reminder details are invalid.');
    const dueAt = parseFutureDueDate(parsed.data.dueAt);
    const deliveryKey = normalizeDeliveryKey(parsed.data.deliveryKey);
    if (!dueAt || !deliveryKey)
      throw new BadRequestException('Reminder due date or delivery key is invalid.');
    const reminder = await this.reminders.create(actor, customerId, {
      title: parsed.data.title,
      dueAt,
      deliveryKey,
    });
    if (!reminder) throw new NotFoundException('Customer not found.');
    return reminder;
  }

  async complete(actor: Actor, reminderId: string) {
    const reminder = await this.reminders.complete(actor, reminderId);
    if (!reminder) throw new NotFoundException('Reminder not found.');
    return reminder;
  }
}
