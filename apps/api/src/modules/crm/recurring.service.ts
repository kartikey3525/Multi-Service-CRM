import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { normalizeCadence, parseFutureRecurringDate } from './recurring.rules';
import { RecurringRepository } from './recurring.repository';

const inputSchema = z.object({ cadence: z.string(), nextDueAt: z.string() }).strict();

@Injectable()
export class RecurringService {
  constructor(private readonly repository: RecurringRepository) {}
  list(actor: Actor) {
    return this.repository.list(actor);
  }
  async create(actor: Actor, orderId: string, body: unknown) {
    const parsed = inputSchema.safeParse(body);
    const cadence = parsed.success ? normalizeCadence(parsed.data.cadence) : null;
    const nextDueAt = parsed.success ? parseFutureRecurringDate(parsed.data.nextDueAt) : null;
    if (!cadence || !nextDueAt)
      throw new BadRequestException('Recurring offer details are invalid.');
    const offer = await this.repository.create(actor, orderId, { cadence, nextDueAt });
    if (!offer) throw new NotFoundException('Completed customer order not found.');
    return offer;
  }
}
