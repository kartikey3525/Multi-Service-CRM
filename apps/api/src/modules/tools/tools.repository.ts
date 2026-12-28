import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { InvoiceClientModel, ToolInvoiceModel, ToolInvoiceSequenceModel } from './models';
import { financialYearFor } from './tools.rules';

@Injectable()
export class ToolsRepository {
  private partner(actor: Actor) {
    if (
      actor.kind !== 'partner' ||
      !actor.partnerId ||
      !actor.permissions.has(Permission.invoicesRead)
    )
      throw new ForbiddenException('Invoice permission is required.');
    return new Types.ObjectId(actor.partnerId);
  }
  listClients(actor: Actor) {
    return InvoiceClientModel.find({ partnerId: this.partner(actor) })
      .sort({ createdAt: -1, _id: 1 })
      .lean();
  }
  async createClient(actor: Actor, input: Record<string, unknown>) {
    const [client] = await InvoiceClientModel.create([
      { ...input, partnerId: this.partner(actor) },
    ]);
    if (!client) throw new Error('Client was not created.');
    return client.toObject();
  }
  async findClientState(actor: Actor, clientId: string) {
    return InvoiceClientModel.findOne({ _id: clientId, partnerId: this.partner(actor) })
      .select('state')
      .lean<{ state: string }>();
  }
  async listInvoices(actor: Actor) {
    return ToolInvoiceModel.find({ partnerId: this.partner(actor) })
      .sort({ createdAt: -1, _id: 1 })
      .lean();
  }
  async createInvoice(actor: Actor, clientId: string, input: Record<string, unknown>) {
    const partnerId = this.partner(actor);
    const client = await InvoiceClientModel.findOne({ _id: clientId, partnerId }).lean<{
      state: string;
    }>();
    if (!client) return null;
    const fy = financialYearFor(new Date(`${String(input.issueDate)}T12:00:00.000Z`));
    const sequence = await ToolInvoiceSequenceModel.findOneAndUpdate(
      { partnerId, financialYear: fy },
      { $inc: { nextValue: 1 } },
      { upsert: true, new: true },
    ).lean<{ nextValue?: number }>();
    const number = sequence?.nextValue ?? 1;
    const invoice = await ToolInvoiceModel.create([
      {
        ...input,
        partnerId,
        clientId: new Types.ObjectId(clientId),
        financialYear: fy,
        number: `PARTNER/${fy}/${String(number).padStart(4, '0')}`,
      },
    ]);
    if (!invoice[0]) throw new Error('Invoice was not created.');
    return invoice[0].toObject();
  }
}
