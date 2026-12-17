import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import {
  formatPaiseToMoney,
  parseMoneyToPaise,
} from '../../common/utils/money.util';
import { Expense } from '../expenses/entities/expense.entity';
import { GroupMember } from '../groups/entities/group-member.entity';
import { Group } from '../groups/entities/group.entity';
import { Settlement } from '../settlements/entities/settlement.entity';

export interface MemberLedgerPaise {
  userId: string;
  name: string;
  email: string;
  totalPaidPaise: number;
  totalOwedPaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  netPaise: number;
}

export interface SimplifiedTransferDto {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: string;
}

@Injectable()
export class BalancesService {
  constructor(
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(GroupMember)
    private readonly memberRepo: Repository<GroupMember>,
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @InjectRepository(Settlement)
    private readonly settlementRepo: Repository<Settlement>,
  ) {}

  async getGroupBalances(groupId: string, requesterId: string) {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const ledger = await this.computeGroupLedgerPaise(groupId);
    const isMember = ledger.some((entry) => entry.userId === requesterId);
    if (!isMember) {
      throw new ForbiddenException('You are not a member of this group');
    }

    const memberBalances = ledger.map((entry) => ({
      userId: entry.userId,
      name: entry.name,
      email: entry.email,
      totalPaid: formatPaiseToMoney(entry.totalPaidPaise),
      totalOwed: formatPaiseToMoney(entry.totalOwedPaise),
      settlementsPaid: formatPaiseToMoney(entry.settlementsPaidPaise),
      settlementsReceived: formatPaiseToMoney(entry.settlementsReceivedPaise),
      netBalance: formatPaiseToMoney(entry.netPaise),
    }));

    const simplifiedTransfers = this.simplifyDebts(ledger);

    return {
      groupId: group.id,
      currency: group.currency,
      memberBalances,
      simplifiedTransfers,
    };
  }

  async getUserNetBalanceInGroup(
    groupId: string,
    userId: string,
  ): Promise<string> {
    const ledger = await this.computeGroupLedgerPaise(groupId);
    const entry = ledger.find((m) => m.userId === userId);
    return formatPaiseToMoney(entry ? entry.netPaise : 0);
  }

  async getUserOverallBalances(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { userId },
      relations: ['group'],
    });

    const sortedGroups = memberships
      .map((m) => m.group)
      .filter((g): g is Group => Boolean(g))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const totalsPaiseByCurrency: Record<
      string,
      {
        totalPaidPaise: number;
        totalSharePaise: number;
        totalOwedPaise: number;
        totalReceivablePaise: number;
        netPaise: number;
      }
    > = {};

    const groupsSummary: Array<{
      groupId: string;
      groupName: string;
      currency: string;
      netBalance: string;
      simplifiedTransfers: SimplifiedTransferDto[];
    }> = [];

    for (const group of sortedGroups) {
      const ledger = await this.computeGroupLedgerPaise(group.id);
      const myEntry = ledger.find((e) => e.userId === userId);
      const myNet = myEntry ? myEntry.netPaise : 0;
      const myPaid = myEntry ? myEntry.totalPaidPaise : 0;
      const myShare = myEntry ? myEntry.totalOwedPaise : 0;

      if (!totalsPaiseByCurrency[group.currency]) {
        totalsPaiseByCurrency[group.currency] = {
          totalPaidPaise: 0,
          totalSharePaise: 0,
          totalOwedPaise: 0,
          totalReceivablePaise: 0,
          netPaise: 0,
        };
      }

      const bucket = totalsPaiseByCurrency[group.currency];
      bucket.totalPaidPaise += myPaid;
      bucket.totalSharePaise += myShare;
      if (myNet < 0) {
        bucket.totalOwedPaise += -myNet;
      } else if (myNet > 0) {
        bucket.totalReceivablePaise += myNet;
      }
      bucket.netPaise += myNet;

      const allTransfers = this.simplifyDebts(ledger);
      groupsSummary.push({
        groupId: group.id,
        groupName: group.name,
        currency: group.currency,
        netBalance: formatPaiseToMoney(myNet),
        simplifiedTransfers: allTransfers,
      });
    }

    const totalsByCurrency: Record<
      string,
      {
        totalPaid: string;
        totalShare: string;
        totalOwed: string;
        totalReceivable: string;
        netBalance: string;
      }
    > = {};

    for (const [currency, bucket] of Object.entries(totalsPaiseByCurrency)) {
      totalsByCurrency[currency] = {
        totalPaid: formatPaiseToMoney(bucket.totalPaidPaise),
        totalShare: formatPaiseToMoney(bucket.totalSharePaise),
        totalOwed: formatPaiseToMoney(bucket.totalOwedPaise),
        totalReceivable: formatPaiseToMoney(bucket.totalReceivablePaise),
        netBalance: formatPaiseToMoney(bucket.netPaise),
      };
    }

    return {
      totalsByCurrency,
      groups: groupsSummary,
    };
  }

  async computeGroupLedgerPaise(
    groupId: string,
    manager?: EntityManager,
  ): Promise<MemberLedgerPaise[]> {
    const memberRepository = manager
      ? manager.getRepository(GroupMember)
      : this.memberRepo;
    const expenseRepository = manager
      ? manager.getRepository(Expense)
      : this.expenseRepo;
    const settlementRepository = manager
      ? manager.getRepository(Settlement)
      : this.settlementRepo;

    const [members, expenses, settlements] = await Promise.all([
      memberRepository.find({
        where: { groupId },
        relations: ['user'],
        order: { joinedAt: 'ASC' },
      }),
      expenseRepository.find({
        where: { groupId, deletedAt: IsNull() },
        relations: ['splits'],
      }),
      settlementRepository.find({
        where: { groupId },
      }),
    ]);

    const map = new Map<string, MemberLedgerPaise>();
    for (const member of members) {
      map.set(member.userId, {
        userId: member.userId,
        name: member.user?.name || 'Unknown',
        email: member.user?.email || '',
        totalPaidPaise: 0,
        totalOwedPaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
        netPaise: 0,
      });
    }

    const ensureEntry = (userId: string): MemberLedgerPaise => {
      let entry = map.get(userId);
      if (!entry) {
        entry = {
          userId,
          name: 'Unknown',
          email: '',
          totalPaidPaise: 0,
          totalOwedPaise: 0,
          settlementsPaidPaise: 0,
          settlementsReceivedPaise: 0,
          netPaise: 0,
        };
        map.set(userId, entry);
      }
      return entry;
    };

    for (const expense of expenses) {
      const expensePaise = parseMoneyToPaise(expense.amount);
      ensureEntry(expense.paidBy).totalPaidPaise += expensePaise;

      for (const split of expense.splits || []) {
        const owedPaise = parseMoneyToPaise(split.amountOwed);
        ensureEntry(split.userId).totalOwedPaise += owedPaise;
      }
    }

    for (const settlement of settlements) {
      const settledPaise = parseMoneyToPaise(settlement.amount);
      ensureEntry(settlement.paidBy).settlementsPaidPaise += settledPaise;
      ensureEntry(settlement.paidTo).settlementsReceivedPaise += settledPaise;
    }

    const result = Array.from(map.values());
    for (const entry of result) {
      entry.netPaise =
        entry.totalPaidPaise -
        entry.totalOwedPaise +
        entry.settlementsPaidPaise -
        entry.settlementsReceivedPaise;
    }

    return result;
  }

  /**
   * Min-Cash-Flow greedy debt simplification in integer paise.
   * Repeatedly matches the largest debtor with the largest creditor (deterministic tie-break by userId).
   */
  simplifyDebts(
    entries: Array<{ userId: string; name: string; netPaise: number }>,
  ): SimplifiedTransferDto[] {
    const debtors = entries
      .filter((e) => e.netPaise < 0)
      .map((e) => ({
        userId: e.userId,
        name: e.name,
        remaining: -e.netPaise,
      }));

    const creditors = entries
      .filter((e) => e.netPaise > 0)
      .map((e) => ({
        userId: e.userId,
        name: e.name,
        remaining: e.netPaise,
      }));

    const transfers: SimplifiedTransferDto[] = [];

    const sortParty = (
      a: { userId: string; remaining: number },
      b: { userId: string; remaining: number },
    ) => {
      if (b.remaining !== a.remaining) {
        return b.remaining - a.remaining;
      }
      return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
    };

    while (true) {
      debtors.sort(sortParty);
      creditors.sort(sortParty);

      const topDebtor = debtors[0];
      const topCreditor = creditors[0];

      if (
        !topDebtor ||
        !topCreditor ||
        topDebtor.remaining <= 0 ||
        topCreditor.remaining <= 0
      ) {
        break;
      }

      const transferPaise = Math.min(
        topDebtor.remaining,
        topCreditor.remaining,
      );

      transfers.push({
        fromUserId: topDebtor.userId,
        fromUserName: topDebtor.name,
        toUserId: topCreditor.userId,
        toUserName: topCreditor.name,
        amount: formatPaiseToMoney(transferPaise),
      });

      topDebtor.remaining -= transferPaise;
      topCreditor.remaining -= transferPaise;
    }

    return transfers;
  }
}
