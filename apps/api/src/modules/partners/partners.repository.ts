import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { KycDocumentModel, PartnerModel, PartnerUserModel } from './models';
import { EmailOutboxModel, PasswordResetModel, RoleModel, UserModel } from '../identity/models';
import { digestToken, hashPassword, randomToken } from '../identity/security';

type Filter = Record<string, unknown>;

/** The only API layer that may import partner-scoped Mongoose models. */
@Injectable()
export class PartnersRepository {
  listPartners(actor: Actor, filter: Filter = {}, permission = 'partners.read') {
    this.requireRead(actor, permission);
    return PartnerModel.find(scopeToActor(actor, filter, 'path'));
  }

  findPartner(actor: Actor, id: Types.ObjectId | string, permission = 'partners.read') {
    this.requireRead(actor, permission);
    return PartnerModel.findOne(scopeToActor(actor, { _id: id }, '_id'));
  }

  findPartnerByFilter(actor: Actor, filter: Filter, permission = 'partners.read') {
    this.requireRead(actor, permission);
    return PartnerModel.findOne(scopeToActor(actor, filter, '_id'));
  }

  findOrderRecipientTaxIdentity(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    this.requireRead(actor, 'orders.create');
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('state gstinEnc')
      .session(session)
      .lean<{ state?: string; gstinEnc?: string }>();
  }

  async findTierForOrder(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    this.requireAdminBypass(actor, Permission.ordersProcess);
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('tier')
      .session(session)
      .lean<{ tier?: string }>();
  }

  async listCommissionUplines(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    this.requireAdminBypass(actor, Permission.ordersProcess);
    const partner = await PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('path')
      .session(session)
      .lean<{ path: Types.ObjectId[] }>();
    if (!partner?.path?.length) return [];
    const ids = partner.path.slice(0, -1);
    const rows = await PartnerModel.find(scopeToActor(actor, { _id: { $in: ids } }, '_id'))
      .select('_id tier')
      .session(session)
      .lean<{ _id: Types.ObjectId; tier?: string }[]>();
    const byId = new Map(rows.map((row) => [String(row._id), row]));
    return ids.flatMap((id, index) => {
      const row = byId.get(String(id));
      return row ? [{ partnerId: row._id, tier: row.tier, level: ids.length - index }] : [];
    });
  }

  async listCommissionPartnerSummaries(actor: Actor, partnerIds: Types.ObjectId[]) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.commissionsRead))
      throw new ForbiddenException('Commission permission is required.');
    return PartnerModel.find(scopeToActor(actor, { _id: { $in: partnerIds } }, '_id'))
      .select('_id code businessName')
      .lean();
  }

  async payoutEligibility(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.payoutsRead))
      throw new ForbiddenException('Payout permission is required.');
    if (!actor.partnerId) return null;
    return PartnerModel.findOne(
      scopeToActor(actor, { _id: new Types.ObjectId(actor.partnerId) }, '_id'),
    )
      .select('status panEnc bankAccountEnc bankIfscEnc email')
      .lean();
  }

  listOrderQueueSummaries(actor: Actor, partnerIds: Types.ObjectId[]) {
    this.requireAdminBypass(actor, Permission.ordersRead);
    return PartnerModel.find(scopeToActor(actor, { _id: { $in: partnerIds } }, '_id'))
      .select('_id code businessName')
      .lean();
  }

  async findInvoicePaymentContact(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.invoicesIssue))
      throw new ForbiddenException('Invoice issue permission is required.');
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('email businessName')
      .session(session)
      .lean();
  }

  async findActivationEmailContact(
    actor: Actor,
    partnerId: Types.ObjectId,
    session: ClientSession,
  ) {
    this.requireAdminBypass(actor, Permission.paymentsRecord);
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('email businessName')
      .session(session)
      .lean();
  }

  async findTopupRejectionContact(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    return this.findTopupFinanceContact(actor, partnerId, session);
  }

  async findTopupFinanceContact(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
      throw new ForbiddenException('Top-up review permission is required.');
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('email businessName')
      .session(session)
      .lean();
  }

  async findTopupReviewPartner(actor: Actor, partnerId: Types.ObjectId) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
      throw new ForbiddenException('Top-up review permission is required.');
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('businessName')
      .lean();
  }

  async findWalletAdjustmentContact(
    actor: Actor,
    partnerId: Types.ObjectId,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException('Wallet adjustment permission is required.');
    return PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('email')
      .session(session)
      .lean();
  }

  async listWalletAdjustmentPartners(actor: Actor, partnerIds: Types.ObjectId[]) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException('Wallet adjustment permission is required.');
    return PartnerModel.find(
      scopeToActor(actor, { _id: { $in: partnerIds }, status: 'active' }, '_id'),
    )
      .select('_id code businessName city tier')
      .sort({ businessName: 1, _id: 1 })
      .lean();
  }

  countPartners(actor: Actor, filter: Filter, permission = 'partners.read') {
    this.requireRead(actor, permission);
    return PartnerModel.countDocuments(scopeToActor(actor, filter, 'parentId'));
  }

  updatePartner(actor: Actor, id: Types.ObjectId | string, filter: Filter, update: Filter) {
    this.requireRead(actor, 'partners.manage');
    return PartnerModel.updateOne(scopeToActor(actor, { _id: id, ...filter }, '_id'), update);
  }

  updatePartnerAndReturn(
    actor: Actor,
    id: Types.ObjectId | string,
    filter: Filter,
    update: Filter,
    returnDocument: 'before' | 'after',
  ) {
    this.requireRead(actor, 'partners.manage');
    return PartnerModel.findOneAndUpdate(
      scopeToActor(actor, { _id: id, ...filter }, '_id'),
      update,
      { returnDocument },
    );
  }

  async activateAfterPlanPayment(
    actor: Actor,
    partnerId: Types.ObjectId,
    activatedAt: Date,
    session: ClientSession,
  ): Promise<{ activated: boolean }> {
    const activated = await PartnerModel.findOneAndUpdate(
      SCOPE_BYPASS(actor, Permission.paymentsRecord, {
        _id: partnerId,
        status: 'pending_payment',
      }),
      { $set: { status: 'active', activatedAt } },
      { session, returnDocument: 'after', runValidators: true },
    ).lean();
    if (activated) return { activated: true };

    const alreadyActive = await PartnerModel.findOne(
      SCOPE_BYPASS(actor, Permission.paymentsRecord, { _id: partnerId, status: 'active' }),
    )
      .session(session)
      .select('_id')
      .lean();
    if (alreadyActive) return { activated: false };

    throw new ConflictException('Only a pending-payment partner can be activated by plan payment.');
  }

  existsPartner(actor: Actor, filter: Filter, permission = 'partners.read') {
    this.requireRead(actor, permission);
    return PartnerModel.exists(scopeToActor(actor, filter, '_id'));
  }

  async listDownline(actor: Actor, partnerId: string) {
    this.requireRead(actor, 'team.read');
    const parent = await PartnerModel.findOne(
      scopeToActor(actor, { _id: partnerId, status: { $ne: 'closed' } }, '_id'),
    )
      .select('_id path')
      .lean();
    if (!parent) return null;
    const rows = await PartnerModel.find(
      scopeToActor(
        actor,
        {
          path: parent._id,
          _id: { $ne: parent._id },
          status: { $ne: 'closed' },
        },
        'path',
      ),
    )
      .select('code parentId path tier status businessName city state')
      .sort({ code: 1 })
      .lean();
    return { parent, rows };
  }

  async membershipForAuthenticatedUser(actor: Actor) {
    if (actor.kind !== 'partner') throw new ForbiddenException('Partner actor is required.');
    return PartnerUserModel.findOne(
      scopeToActor(actor, { userId: actor.userId, status: 'active' }, 'userId'),
    )
      .select('partnerId')
      .lean();
  }

  async partnerForAuthenticatedMembership(actor: Actor, partnerId: Types.ObjectId | string) {
    if (actor.kind !== 'partner') throw new ForbiddenException('Partner actor is required.');
    return PartnerModel.findOne(
      scopeToActor(actor, { _id: partnerId, status: { $ne: 'closed' } }, '_id'),
    )
      .select('_id path status')
      .lean();
  }

  async expandPartnerPath(actor: Actor, partnerId: Types.ObjectId | string) {
    const rows = await PartnerModel.distinct(
      '_id',
      scopeToActor(actor, { path: partnerId, status: { $ne: 'closed' } }, 'path'),
    );
    return rows.map(String);
  }

  listKycDocuments(actor: Actor, filter: Filter, permission?: string) {
    if (actor.kind === 'admin') this.requireAdminBypass(actor, permission ?? 'partners.read');
    else if (!actor.permissions.has('files.download') && !actor.permissions.has('identity.me'))
      throw new ForbiddenException('KYC document access is not permitted.');
    return KycDocumentModel.find(
      actor.kind === 'admin'
        ? SCOPE_BYPASS(actor, permission ?? 'partners.read', filter)
        : scopeToActor(actor, filter, 'ownerId'),
    );
  }

  findKycDocument(actor: Actor, id: Types.ObjectId | string) {
    if (actor.kind === 'admin') {
      const canRead =
        actor.permissions.has('files.download') &&
        (actor.permissions.has('partners.read') || actor.permissions.has('applications.read'));
      if (!canRead) throw new ForbiddenException('KYC document access is not permitted.');
      const ownerTypes = [
        ...(actor.permissions.has('partners.read') ? ['partner'] : []),
        ...(actor.permissions.has('applications.read') ? ['application'] : []),
      ];
      return KycDocumentModel.findOne(
        SCOPE_BYPASS(actor, 'files.download', { _id: id, ownerType: { $in: ownerTypes } }),
      );
    }
    if (!actor.permissions.has('files.download'))
      throw new ForbiddenException('KYC document access is not permitted.');
    return KycDocumentModel.findOne(
      scopeToActor(actor, { _id: id, ownerType: 'partner' }, 'ownerId'),
    );
  }

  createKycDocument(actor: Actor, document: Filter) {
    if (actor.kind === 'admin') {
      this.requireAdminBypass(actor, 'applications.review');
      if (document.ownerType !== 'application')
        throw new ForbiddenException('Administrators may attach KYC only to applications.');
    } else {
      const ownerId = String(document.ownerId);
      if (
        !actor.permissions.has('files.upload') ||
        document.ownerType !== 'partner' ||
        !actor.partnerPath?.includes(ownerId)
      )
        throw new ForbiddenException('KYC document owner is outside the actor scope.');
      // Validate the same owner constraint used for reads before creating a scoped row.
      scopeToActor(actor, { ownerId: new Types.ObjectId(ownerId) }, 'ownerId');
    }
    return KycDocumentModel.create(document);
  }

  moveApplicationKycToPartner(
    actor: Actor,
    applicationId: Types.ObjectId,
    partnerId: Types.ObjectId,
    session: ClientSession,
  ) {
    this.requireAdminBypass(actor, 'applications.review');
    return KycDocumentModel.updateMany(
      SCOPE_BYPASS(actor, 'applications.review', {
        ownerType: 'application',
        ownerId: applicationId,
      }),
      { $set: { ownerType: 'partner', ownerId: partnerId } },
      { session },
    );
  }

  createPartner(actor: Actor, partner: Filter, session: ClientSession) {
    this.requireAdminBypass(actor, 'applications.review');
    return PartnerModel.create([partner], { session });
  }

  createPartnerUser(actor: Actor, membership: Filter, session: ClientSession) {
    this.requireAdminBypass(actor, 'applications.review');
    return PartnerUserModel.create([membership], { session });
  }

  listPartnerUsers(actor: Actor, filter: Filter) {
    this.requireRead(actor, 'partners.manage');
    return PartnerUserModel.find(scopeToActor(actor, filter, 'partnerId'));
  }

  async listTeam(actor: Actor) {
    this.requirePartnerTeam(actor, Permission.teamRead);
    const memberships = await PartnerUserModel.find(
      scopeToActor(actor, { partnerId: new Types.ObjectId(actor.partnerId) }, 'partnerId'),
    )
      .sort({ role: 1, createdAt: 1, _id: 1 })
      .lean();
    const users = await UserModel.find({ _id: { $in: memberships.map((row) => row.userId) } })
      .select('email name mobile status')
      .lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));
    return memberships.map((membership) => {
      const user = byId.get(String(membership.userId));
      return {
        _id: String(membership._id),
        userId: String(membership.userId),
        email: user?.email ?? '',
        name: user?.name ?? '',
        mobile: user?.mobile ?? null,
        role: membership.role,
        staffPermissions: membership.staffPermissions,
        status: membership.status,
      };
    });
  }

  async createTeamMember(
    actor: Actor,
    input: { email: string; name: string; staffPermissions: string[] },
    session: ClientSession,
  ) {
    this.requirePartnerTeam(actor, Permission.teamManage);
    const email = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email }).session(session).select('_id').lean();
    if (existing) throw new ConflictException('A user with this email already exists.');
    const role = await RoleModel.findOne({ key: 'partner_staff', kind: 'partner' })
      .session(session)
      .select('_id')
      .lean();
    if (!role) throw new Error('Partner staff role is not seeded.');
    const [user] = await UserModel.create(
      [
        {
          email,
          passwordHash: await hashPassword(randomToken()),
          name: input.name.trim(),
          kind: 'partner',
          status: 'active',
          roleIds: [role._id],
          totpEnabled: false,
          recoveryCodeHashes: [],
          failedLogins: 0,
        },
      ],
      { session },
    );
    if (!user) throw new Error('Team user insert returned no user.');
    const partnerId = new Types.ObjectId(actor.partnerId);
    const [membership] = await PartnerUserModel.create(
      [
        {
          partnerId,
          userId: user._id,
          role: 'staff',
          staffPermissions: input.staffPermissions,
          status: 'active',
        },
      ],
      { session },
    );
    const inviteToken = randomToken();
    const reset = await PasswordResetModel.create(
      [
        {
          userId: user._id,
          tokenHash: digestToken(inviteToken),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          createdAt: new Date(),
        },
      ],
      { session },
    );
    const resetUrl = new URL('/reset-password', process.env.APP_BASE_URL ?? 'http://localhost');
    resetUrl.searchParams.set('token', inviteToken);
    await EmailOutboxModel.create(
      [
        {
          to: email,
          template: 'password_reset',
          variables: { resetUrl: resetUrl.toString() },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
    return { membership, user, invitationId: String(reset[0]?._id ?? '') };
  }

  async updateTeamMember(
    actor: Actor,
    membershipId: string,
    update: { status?: 'active' | 'disabled'; staffPermissions?: string[] },
    session: ClientSession,
  ) {
    this.requirePartnerTeam(actor, Permission.teamManage);
    const membership = await PartnerUserModel.findOne(
      scopeToActor(actor, { _id: membershipId }, 'partnerId'),
    ).session(session);
    if (!membership) throw new NotFoundException('Team member not found.');
    if (membership.role === 'owner')
      throw new ForbiddenException('The partner owner cannot be changed.');
    if (update.staffPermissions) membership.staffPermissions = update.staffPermissions;
    if (update.status) membership.status = update.status;
    await membership.save({ session });
    if (update.status) {
      await UserModel.updateOne(
        { _id: membership.userId },
        { $set: { status: update.status } },
        { session },
      );
    }
    return membership.toObject();
  }

  private requirePartnerTeam(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.partnerId || !actor.permissions.has(permission))
      throw new ForbiddenException('Partner team permission is required.');
  }

  private requireRead(actor: Actor, permission: string) {
    if (actor.kind === 'admin') this.requireAdminBypass(actor, permission);
    else if (!actor.permissions.has(permission)) throw new ForbiddenException('Permission denied.');
  }

  private requireAdminBypass(actor: Actor, permission: string) {
    if (actor.kind !== 'admin' || !actor.permissions.has(permission))
      throw new ForbiddenException('The named administrator scope bypass is not authorized.');
  }
}

/** Named exception for an admin-only query. The caller checks its route permission first. */
function SCOPE_BYPASS(actor: Actor, permission: string, filter: Filter): Filter {
  if (actor.kind !== 'admin' || !actor.permissions.has(permission))
    throw new ForbiddenException('The named administrator scope bypass is not authorized.');
  return scopeToActor(actor, filter);
}
