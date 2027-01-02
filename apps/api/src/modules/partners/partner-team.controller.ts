import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { AuditService } from '../identity/audit.service';
import { PartnersRepository } from './partners.repository';

type RequestWithActor = Request & { actor?: Actor };
const allowedStaffPermissions: Set<string> = new Set([
  Permission.ordersRead,
  Permission.ordersCreate,
  Permission.walletRead,
  Permission.customersRead,
  Permission.leadsRead,
  Permission.leadsManage,
  Permission.filesUpload,
  Permission.filesDownload,
]);
const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  staffPermissions: z.array(z.string()).max(20),
});
const updateSchema = z
  .object({
    status: z.enum(['active', 'disabled']).optional(),
    staffPermissions: z.array(z.string()).max(20).optional(),
  })
  .refine((value) => value.status !== undefined || value.staffPermissions !== undefined);

export function validateStaffPermissions(values: string[]) {
  const unique = [...new Set(values)];
  if (unique.some((permission) => !allowedStaffPermissions.has(permission)))
    throw new BadRequestException('One or more staff permissions are not allowed.');
  return unique;
}

@Controller('v1/partner/team')
export class PartnerTeamController {
  constructor(
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission(Permission.teamRead, 'partner')
  async list(@Req() request: RequestWithActor) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return { items: await this.partners.listTeam(request.actor) };
  }

  @Post()
  @RequirePermission(Permission.teamManage, 'partner')
  async create(@Body() body: unknown, @Req() request: RequestWithActor) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const input = createSchema.parse(body);
    const session = await mongoose.startSession();
    try {
      let result: Awaited<ReturnType<PartnersRepository['createTeamMember']>> | undefined;
      await session.withTransaction(async () => {
        const created = await this.partners.createTeamMember(
          request.actor!,
          { ...input, staffPermissions: validateStaffPermissions(input.staffPermissions) },
          session,
        );
        if (!created.membership) throw new Error('Team membership insert returned no membership.');
        result = created;
        await this.audit.record(
          request,
          {
            action: 'partner.team.invite',
            entity: 'partner_user',
            entityId: String(created.membership._id),
            after: { email: input.email },
          },
          session,
        );
      });
      if (!result) throw new Error('Team invitation transaction returned no result.');
      return {
        userId: String(result.user._id),
        membershipId: String(result.membership!._id),
        invitationId: result.invitationId,
      };
    } finally {
      await session.endSession();
    }
  }

  @Patch(':membershipId')
  @RequirePermission(Permission.teamManage, 'partner')
  async update(
    @Param('membershipId') membershipId: string,
    @Body() body: unknown,
    @Req() request: RequestWithActor,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const input = updateSchema.parse(body);
    if (!/^[a-f\d]{24}$/i.test(membershipId))
      throw new BadRequestException('Invalid team member ID.');
    const session = await mongoose.startSession();
    try {
      let result: Awaited<ReturnType<PartnersRepository['updateTeamMember']>> | undefined;
      await session.withTransaction(async () => {
        const update: { status?: 'active' | 'disabled'; staffPermissions?: string[] } = {};
        if (input.status !== undefined) update.status = input.status;
        if (input.staffPermissions !== undefined)
          update.staffPermissions = validateStaffPermissions(input.staffPermissions);
        result = await this.partners.updateTeamMember(
          request.actor!,
          membershipId,
          update,
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'partner.team.update',
            entity: 'partner_user',
            entityId: membershipId,
            after: {
              ...(input.status ? { status: input.status } : {}),
              ...(input.staffPermissions ? { staffPermissions: input.staffPermissions } : {}),
            },
          },
          session,
        );
      });
      return {
        id: membershipId,
        status: result?.status,
        staffPermissions: result?.staffPermissions,
      };
    } finally {
      await session.endSession();
    }
  }
}
