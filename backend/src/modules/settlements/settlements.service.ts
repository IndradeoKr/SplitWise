import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  formatPaiseToMoney,
  parseMoneyToPaise,
  parsePositiveMoneyToPaise,
} from '../../common/utils/money.util';
import { BalancesService } from '../balances/balances.service';
import { GroupMember } from '../groups/entities/group-member.entity';
import { Group } from '../groups/entities/group.entity';
import { NotificationType } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { toCompactUserDto } from '../users/entities/user.entity';
import { CreateSettlementDto } from './dto/create-settlement.dto';
import { Settlement } from './entities/settlement.entity';

@Injectable()
export class SettlementsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Settlement)
    private readonly settlementRepo: Repository<Settlement>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(GroupMember)
    private readonly memberRepo: Repository<GroupMember>,
    private readonly balancesService: BalancesService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createSettlement(
    groupId: string,
    dto: CreateSettlementDto,
    requesterId: string,
    headerIdempotencyKey?: string,
  ) {
    if (dto.paidBy === dto.paidTo) {
      throw new BadRequestException(
        'Sender (paidBy) and recipient (paidTo) must be different users',
      );
    }

    const amountPaise = parsePositiveMoneyToPaise(dto.amount, 'amount');
    const formattedAmount = formatPaiseToMoney(amountPaise);
    const effectiveIdempotencyKey =
      (dto.idempotencyKey || headerIdempotencyKey || '').trim() || null;

    try {
      const settlementId = await this.dataSource.transaction(
        async (manager) => {
          const groupRepository = manager.getRepository(Group);
          const memberRepository = manager.getRepository(GroupMember);
          const settlementRepository = manager.getRepository(Settlement);

          const group = await groupRepository.findOne({
            where: { id: groupId },
          });
          if (!group) {
            throw new NotFoundException('Group not found');
          }

          const memberships = await memberRepository.find({
            where: { groupId },
          });
          const memberIds = new Set(memberships.map((m) => m.userId));

          if (!memberIds.has(requesterId)) {
            throw new ForbiddenException('You are not a member of this group');
          }

          if (!memberIds.has(dto.paidBy) || !memberIds.has(dto.paidTo)) {
            throw new BadRequestException(
              'Both paidBy and paidTo must be members of the group',
            );
          }

          const isAuthorizedToRecord =
            requesterId === dto.paidBy ||
            requesterId === dto.paidTo ||
            requesterId === group.createdBy;
          if (!isAuthorizedToRecord) {
            throw new ForbiddenException(
              'Only the payer, recipient, or group creator can record a settlement',
            );
          }

          if (effectiveIdempotencyKey) {
            const existing = await settlementRepository.findOne({
              where: {
                groupId,
                idempotencyKey: effectiveIdempotencyKey,
              },
            });
            if (existing) {
              const matchesPayload =
                existing.paidBy === dto.paidBy &&
                existing.paidTo === dto.paidTo &&
                parseMoneyToPaise(existing.amount) === amountPaise;

              if (!matchesPayload) {
                throw new ConflictException(
                  'Idempotency key has already been used with different settlement parameters',
                );
              }
              return existing.id;
            }
          }

          const ledger = await this.balancesService.computeGroupLedgerPaise(
            groupId,
            manager,
          );
          const payerLedger = ledger.find((e) => e.userId === dto.paidBy);
          const recipientLedger = ledger.find((e) => e.userId === dto.paidTo);

          const payerNet = payerLedger ? payerLedger.netPaise : 0;
          const recipientNet = recipientLedger ? recipientLedger.netPaise : 0;

          if (payerNet >= 0) {
            throw new BadRequestException(
              'Payer does not have an outstanding negative balance in this group',
            );
          }
          if (recipientNet <= 0) {
            throw new BadRequestException(
              'Recipient is not owed an outstanding positive balance in this group',
            );
          }

          const maxSettleablePaise = Math.min(-payerNet, recipientNet);
          if (amountPaise > maxSettleablePaise) {
            throw new BadRequestException(
              `Settlement amount (${formattedAmount}) exceeds maximum settleable debt (${formatPaiseToMoney(maxSettleablePaise)})`,
            );
          }

          const entity = settlementRepository.create({
            groupId,
            paidBy: dto.paidBy,
            paidTo: dto.paidTo,
            amount: formattedAmount,
            idempotencyKey: effectiveIdempotencyKey,
            note: dto.note ? dto.note.trim() : null,
          });
          const saved = await settlementRepository.save(entity);

          const notifyTargets = Array.from(
            new Set([dto.paidBy, dto.paidTo]),
          ).filter((uid) => uid !== requesterId);

          if (notifyTargets.length > 0) {
            await this.notificationsService.createMany(
              notifyTargets.map((uid) => ({
                userId: uid,
                groupId: group.id,
                type: NotificationType.SETTLEMENT_RECORDED,
                title: 'Settlement recorded',
                message: `A settlement of ${group.currency} ${formattedAmount} was recorded in "${group.name}"`,
                metadata: {
                  settlementId: saved.id,
                  groupId: group.id,
                  amount: formattedAmount,
                  paidBy: dto.paidBy,
                  paidTo: dto.paidTo,
                },
              })),
              manager,
            );
          }

          return saved.id;
        },
      );

      const loaded = await this.settlementRepo.findOne({
        where: { id: settlementId },
        relations: ['group', 'paidByUser', 'paidToUser'],
      });
      return this.formatSettlementResponse(loaded!);
    } catch (error: any) {
      // Handle unique violation race condition on (group_id, idempotency_key)
      if (
        effectiveIdempotencyKey &&
        (error?.code === '23505' ||
          String(error?.message || '').includes(
            'UQ_settlements_group_idempotency_key',
          ))
      ) {
        const existing = await this.settlementRepo.findOne({
          where: { groupId, idempotencyKey: effectiveIdempotencyKey },
          relations: ['group', 'paidByUser', 'paidToUser'],
        });
        if (existing) {
          const matchesPayload =
            existing.paidBy === dto.paidBy &&
            existing.paidTo === dto.paidTo &&
            parseMoneyToPaise(existing.amount) === amountPaise;
          if (!matchesPayload) {
            throw new ConflictException(
              'Idempotency key has already been used with different settlement parameters',
            );
          }
          return this.formatSettlementResponse(existing);
        }
      }
      throw error;
    }
  }

  async listGroupSettlements(groupId: string, requesterId: string) {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const membership = await this.memberRepo.findOne({
      where: { groupId, userId: requesterId },
    });
    if (!membership) {
      throw new ForbiddenException('You are not a member of this group');
    }

    const settlements = await this.settlementRepo.find({
      where: { groupId },
      relations: ['group', 'paidByUser', 'paidToUser'],
      order: { createdAt: 'DESC' },
    });

    return settlements.map((s) => this.formatSettlementResponse(s));
  }

  async getUserSettlements(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { userId },
    });
    const groupIds = memberships.map((m) => m.groupId);
    if (groupIds.length === 0) {
      return [];
    }

    const settlements = await this.settlementRepo.find({
      where: { groupId: In(groupIds) },
      relations: ['group', 'paidByUser', 'paidToUser'],
      order: { createdAt: 'DESC' },
    });

    return settlements.map((s) => this.formatSettlementResponse(s));
  }

  private formatSettlementResponse(settlement: Settlement) {
    return {
      id: settlement.id,
      groupId: settlement.groupId,
      groupName: settlement.group?.name,
      currency: settlement.group?.currency,
      paidBy: settlement.paidBy,
      paidByUser: toCompactUserDto(settlement.paidByUser),
      paidTo: settlement.paidTo,
      paidToUser: toCompactUserDto(settlement.paidToUser),
      amount: formatPaiseToMoney(parseMoneyToPaise(settlement.amount)),
      idempotencyKey: settlement.idempotencyKey ?? null,
      note: settlement.note ?? null,
      createdAt: settlement.createdAt,
    };
  }
}
