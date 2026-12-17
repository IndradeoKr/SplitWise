import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import {
  formatPaiseToMoney,
  parseMoneyToPaise,
} from '../../common/utils/money.util';
import { GroupMember } from '../groups/entities/group-member.entity';
import { Group } from '../groups/entities/group.entity';
import { NotificationType } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { toCompactUserDto } from '../users/entities/user.entity';
import {
  CreateExpenseDto,
  ExpenseParticipantDto,
} from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import {
  ExpenseAuditAction,
  ExpenseAuditLog,
} from './entities/expense-audit-log.entity';
import { ExpenseSplit } from './entities/expense-split.entity';
import { Expense, SplitType } from './entities/expense.entity';
import {
  CalculatedSplit,
  SplitCalculatorService,
} from './split-calculator.service';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(GroupMember)
    private readonly memberRepo: Repository<GroupMember>,
    private readonly splitCalculator: SplitCalculatorService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createExpense(
    groupId: string,
    dto: CreateExpenseDto,
    requesterId: string,
  ) {
    const { group, memberIds } = await this.loadGroupAndVerifyMembership(
      groupId,
      requesterId,
    );

    this.validateGroupParticipants(dto.paidBy, dto.participants, memberIds);

    const { formattedTotal, splits } = this.splitCalculator.calculateSplits(
      dto.amount,
      dto.splitType,
      dto.participants,
    );

    const createdExpenseId = await this.dataSource.transaction(
      async (manager) => {
        const expenseRepository = manager.getRepository(Expense);
        const auditRepository = manager.getRepository(ExpenseAuditLog);

        const expense = expenseRepository.create({
          groupId: group.id,
          paidBy: dto.paidBy,
          description: dto.description.trim(),
          amount: formattedTotal,
          splitType: dto.splitType,
          createdBy: requesterId,
          deletedAt: null,
        });
        const savedExpense = await expenseRepository.save(expense);

        const savedSplits = await this.persistSplits(
          manager,
          savedExpense.id,
          splits,
        );

        const snapshot = this.buildAuditSnapshot(savedExpense, savedSplits);
        const auditLog = auditRepository.create({
          expenseId: savedExpense.id,
          action: ExpenseAuditAction.CREATE,
          changedBy: requesterId,
          previousState: null,
          newState: snapshot,
        });
        await auditRepository.save(auditLog);

        const recipientIds = this.collectNotificationRecipients(
          requesterId,
          dto.paidBy,
          splits.map((s) => s.userId),
        );

        if (recipientIds.length > 0) {
          await this.notificationsService.createMany(
            recipientIds.map((uid) => ({
              userId: uid,
              groupId: group.id,
              type: NotificationType.EXPENSE_CREATED,
              title: 'New expense added',
              message: `"${savedExpense.description}" (${group.currency} ${formattedTotal}) was added in "${group.name}"`,
              metadata: {
                expenseId: savedExpense.id,
                groupId: group.id,
                amount: formattedTotal,
              },
            })),
            manager,
          );
        }

        return savedExpense.id;
      },
    );

    const fullExpense = await this.loadExpenseWithRelations(createdExpenseId);
    return this.formatExpenseResponse(fullExpense!);
  }

  async listGroupExpenses(
    groupId: string,
    requesterId: string,
    includeDeleted = false,
  ) {
    await this.loadGroupAndVerifyMembership(groupId, requesterId);

    const expenses = await this.expenseRepo.find({
      where: includeDeleted ? { groupId } : { groupId, deletedAt: IsNull() },
      relations: ['paidByUser', 'splits', 'splits.user'],
      order: { createdAt: 'DESC' },
    });

    return expenses.map((exp) => this.formatExpenseResponse(exp));
  }

  async getExpenseDetails(expenseId: string, requesterId: string) {
    const expense = await this.expenseRepo.findOne({
      where: { id: expenseId },
      relations: [
        'paidByUser',
        'splits',
        'splits.user',
        'auditLogs',
        'auditLogs.changedByUser',
      ],
    });
    if (!expense) {
      throw new NotFoundException('Expense not found');
    }

    await this.loadGroupAndVerifyMembership(expense.groupId, requesterId);

    const base = this.formatExpenseResponse(expense);
    const auditLogs = [...(expense.auditLogs || [])]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((log) => ({
        id: log.id,
        expenseId: log.expenseId,
        action: log.action,
        changedBy: log.changedBy,
        changedByUser: toCompactUserDto(log.changedByUser),
        previousState: log.previousState,
        newState: log.newState,
        createdAt: log.createdAt,
      }));

    return {
      ...base,
      auditLogs,
    };
  }

  async updateExpense(
    expenseId: string,
    dto: UpdateExpenseDto,
    requesterId: string,
  ) {
    const existing = await this.loadExpenseWithRelations(expenseId);
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (existing.deletedAt) {
      throw new BadRequestException('Cannot edit a deleted expense');
    }

    const { group, memberIds } = await this.loadGroupAndVerifyMembership(
      existing.groupId,
      requesterId,
    );

    this.verifyModifyPermission(existing, group, requesterId);

    const nextDescription =
      dto.description !== undefined
        ? dto.description.trim()
        : existing.description;
    const nextAmount =
      dto.amount !== undefined
        ? dto.amount
        : formatPaiseToMoney(parseMoneyToPaise(existing.amount));
    const nextPaidBy = dto.paidBy ?? existing.paidBy;
    const nextSplitType: SplitType = dto.splitType ?? existing.splitType;

    const nextParticipants: ExpenseParticipantDto[] =
      dto.participants ??
      existing.splits.map((s) => ({
        userId: s.userId,
        amount: formatPaiseToMoney(parseMoneyToPaise(s.amountOwed)),
        percentage:
          s.percentage !== null && s.percentage !== undefined
            ? Number(formatPaiseToMoney(parseMoneyToPaise(s.percentage)))
            : undefined,
      }));

    this.validateGroupParticipants(nextPaidBy, nextParticipants, memberIds);

    const { formattedTotal, splits } = this.splitCalculator.calculateSplits(
      nextAmount,
      nextSplitType,
      nextParticipants,
    );

    await this.dataSource.transaction(async (manager) => {
      const expenseRepository = manager.getRepository(Expense);
      const splitRepository = manager.getRepository(ExpenseSplit);
      const auditRepository = manager.getRepository(ExpenseAuditLog);

      const previousState = this.buildAuditSnapshot(existing, existing.splits);

      await splitRepository.delete({ expenseId: existing.id });

      existing.description = nextDescription;
      existing.amount = formattedTotal;
      existing.paidBy = nextPaidBy;
      existing.splitType = nextSplitType;
      // Avoid cascading stale existing.splits
      delete (existing as any).splits;
      delete (existing as any).paidByUser;

      const updatedExpense = await expenseRepository.save(existing);
      const savedSplits = await this.persistSplits(
        manager,
        updatedExpense.id,
        splits,
      );

      const newState = this.buildAuditSnapshot(updatedExpense, savedSplits);
      const auditLog = auditRepository.create({
        expenseId: updatedExpense.id,
        action: ExpenseAuditAction.UPDATE,
        changedBy: requesterId,
        previousState,
        newState,
      });
      await auditRepository.save(auditLog);

      const recipientIds = this.collectNotificationRecipients(
        requesterId,
        nextPaidBy,
        splits.map((s) => s.userId),
      );

      if (recipientIds.length > 0) {
        await this.notificationsService.createMany(
          recipientIds.map((uid) => ({
            userId: uid,
            groupId: group.id,
            type: NotificationType.EXPENSE_UPDATED,
            title: 'Expense updated',
            message: `"${updatedExpense.description}" (${group.currency} ${formattedTotal}) was updated in "${group.name}"`,
            metadata: {
              expenseId: updatedExpense.id,
              groupId: group.id,
              amount: formattedTotal,
            },
          })),
          manager,
        );
      }
    });

    const refreshed = await this.loadExpenseWithRelations(existing.id);
    return this.formatExpenseResponse(refreshed!);
  }

  async deleteExpense(expenseId: string, requesterId: string) {
    const existing = await this.loadExpenseWithRelations(expenseId);
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (existing.deletedAt) {
      throw new BadRequestException('Expense is already deleted');
    }

    const { group } = await this.loadGroupAndVerifyMembership(
      existing.groupId,
      requesterId,
    );

    this.verifyModifyPermission(existing, group, requesterId);

    await this.dataSource.transaction(async (manager) => {
      const expenseRepository = manager.getRepository(Expense);
      const auditRepository = manager.getRepository(ExpenseAuditLog);

      const previousState = this.buildAuditSnapshot(existing, existing.splits);
      const deletedAt = new Date();

      existing.deletedAt = deletedAt;
      const existingSplitUserIds = (existing.splits || []).map((s) => s.userId);
      delete (existing as any).splits;
      delete (existing as any).paidByUser;
      await expenseRepository.save(existing);

      const auditLog = auditRepository.create({
        expenseId: existing.id,
        action: ExpenseAuditAction.DELETE,
        changedBy: requesterId,
        previousState,
        newState: {
          ...previousState,
          deletedAt: deletedAt.toISOString(),
        },
      });
      await auditRepository.save(auditLog);

      const recipientIds = this.collectNotificationRecipients(
        requesterId,
        existing.paidBy,
        existingSplitUserIds,
      );

      if (recipientIds.length > 0) {
        await this.notificationsService.createMany(
          recipientIds.map((uid) => ({
            userId: uid,
            groupId: group.id,
            type: NotificationType.EXPENSE_DELETED,
            title: 'Expense deleted',
            message: `"${existing.description}" was deleted in "${group.name}"`,
            metadata: {
              expenseId: existing.id,
              groupId: group.id,
            },
          })),
          manager,
        );
      }
    });

    return {
      message: 'Expense deleted',
      id: existing.id,
    };
  }

  async persistSplits(
    manager: EntityManager,
    expenseId: string,
    splits: CalculatedSplit[],
  ): Promise<ExpenseSplit[]> {
    const splitRepository = manager.getRepository(ExpenseSplit);
    const entities = splits.map((split) =>
      splitRepository.create({
        expenseId,
        userId: split.userId,
        amountOwed: split.amountOwed,
        percentage: split.percentage,
      }),
    );
    return splitRepository.save(entities);
  }

  private async loadGroupAndVerifyMembership(
    groupId: string,
    requesterId: string,
  ): Promise<{ group: Group; memberIds: Set<string> }> {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const memberships = await this.memberRepo.find({ where: { groupId } });
    const memberIds = new Set(memberships.map((m) => m.userId));

    if (!memberIds.has(requesterId)) {
      throw new ForbiddenException('You are not a member of this group');
    }

    return { group, memberIds };
  }

  private validateGroupParticipants(
    paidBy: string,
    participants: ExpenseParticipantDto[],
    memberIds: Set<string>,
  ) {
    if (!memberIds.has(paidBy)) {
      throw new BadRequestException('Payer must be a member of the group');
    }

    for (const participant of participants) {
      if (!memberIds.has(participant.userId)) {
        throw new BadRequestException(
          `Participant ${participant.userId} is not a member of the group`,
        );
      }
    }
  }

  private verifyModifyPermission(
    expense: Expense,
    group: Group,
    requesterId: string,
  ) {
    const canModify =
      requesterId === expense.createdBy ||
      requesterId === expense.paidBy ||
      requesterId === group.createdBy;

    if (!canModify) {
      throw new ForbiddenException(
        'Only the expense creator, payer, or group creator can modify this expense',
      );
    }
  }

  private async loadExpenseWithRelations(
    expenseId: string,
  ): Promise<Expense | null> {
    return this.expenseRepo.findOne({
      where: { id: expenseId },
      relations: ['paidByUser', 'splits', 'splits.user'],
    });
  }

  private buildAuditSnapshot(expense: Expense, splits: ExpenseSplit[]) {
    return {
      description: expense.description,
      amount: formatPaiseToMoney(parseMoneyToPaise(expense.amount)),
      paidBy: expense.paidBy,
      splitType: expense.splitType,
      deletedAt: expense.deletedAt ? expense.deletedAt.toISOString() : null,
      splits: [...(splits || [])]
        .sort((a, b) =>
          a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
        )
        .map((s) => ({
          userId: s.userId,
          amountOwed: formatPaiseToMoney(parseMoneyToPaise(s.amountOwed)),
          percentage:
            s.percentage !== null && s.percentage !== undefined
              ? Number(formatPaiseToMoney(parseMoneyToPaise(s.percentage)))
              : null,
        })),
    };
  }

  private collectNotificationRecipients(
    requesterId: string,
    paidBy: string,
    participantIds: string[],
  ): string[] {
    const unique = new Set<string>([paidBy, ...participantIds]);
    unique.delete(requesterId);
    return Array.from(unique);
  }

  private formatExpenseResponse(expense: Expense) {
    const sortedSplits = [...(expense.splits || [])].sort((a, b) =>
      a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
    );

    return {
      id: expense.id,
      groupId: expense.groupId,
      description: expense.description,
      amount: formatPaiseToMoney(parseMoneyToPaise(expense.amount)),
      paidBy: expense.paidBy,
      paidByUser: toCompactUserDto(expense.paidByUser),
      splitType: expense.splitType,
      createdBy: expense.createdBy,
      createdAt: expense.createdAt,
      updatedAt: expense.updatedAt,
      deletedAt: expense.deletedAt ?? null,
      splits: sortedSplits.map((split) => ({
        id: split.id,
        userId: split.userId,
        user: toCompactUserDto(split.user),
        amountOwed: formatPaiseToMoney(parseMoneyToPaise(split.amountOwed)),
        percentage:
          split.percentage !== null && split.percentage !== undefined
            ? Number(formatPaiseToMoney(parseMoneyToPaise(split.percentage)))
            : null,
      })),
    };
  }
}
