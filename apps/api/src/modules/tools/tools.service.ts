import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { PartnersRepository } from '../partners/partners.repository';
import { ToolsRepository } from './tools.repository';
import { parseInvoiceClientInput, parsePartnerInvoiceInput } from './tools.rules';
@Injectable()
export class ToolsService {
  constructor(
    private readonly repo: ToolsRepository,
    private readonly partners: PartnersRepository,
  ) {}
  listClients(actor: Actor) {
    return this.repo.listClients(actor);
  }
  createClient(actor: Actor, body: unknown) {
    try {
      return this.repo.createClient(actor, parseInvoiceClientInput(body));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
  async listInvoices(actor: Actor) {
    return this.repo.listInvoices(actor);
  }
  async createInvoice(actor: Actor, clientId: string, body: unknown) {
    const seller = actor.partnerId
      ? await this.partners
          .findPartner(actor, actor.partnerId, 'invoices.read')
          .select('state code')
          .lean<{ state: string; code: string }>()
      : null;
    if (!seller) throw new NotFoundException('Partner not found.');
    try {
      const client = await this.repo.findClientState(actor, clientId);
      if (!client) throw new NotFoundException('Invoice client not found.');
      const parsed = parsePartnerInvoiceInput(body, seller.state, client.state);
      const created = await this.repo.createInvoice(actor, clientId, parsed);
      if (!created) throw new NotFoundException('Invoice client not found.');
      return created;
    } catch (e) {
      if (e instanceof NotFoundException) throw e;
      throw new BadRequestException((e as Error).message);
    }
  }
}
