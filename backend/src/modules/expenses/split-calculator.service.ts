import { BadRequestException, Injectable } from '@nestjs/common';
import {
  formatBpsToPercentageString,
  formatPaiseToMoney,
  parseMoneyToPaise,
  parsePercentageToBps,
  parsePositiveMoneyToPaise,
} from '../../common/utils/money.util';
import { ExpenseParticipantDto } from './dto/create-expense.dto';
import { SplitType } from './entities/expense.entity';

export interface CalculatedSplit {
  userId: string;
  amountPaise: number;
  amountOwed: string;
  percentage: string | null;
}

@Injectable()
export class SplitCalculatorService {
  calculateSplits(
    amount: string,
    splitType: SplitType,
    participants: ExpenseParticipantDto[],
  ): { totalPaise: number; formattedTotal: string; splits: CalculatedSplit[] } {
    const totalPaise = parsePositiveMoneyToPaise(amount, 'amount');

    if (!Array.isArray(participants) || participants.length === 0) {
      throw new BadRequestException('At least one participant is required');
    }

    const seenUsers = new Set<string>();
    for (const participant of participants) {
      if (!participant.userId) {
        throw new BadRequestException('Each participant must have a userId');
      }
      if (seenUsers.has(participant.userId)) {
        throw new BadRequestException(
          `Duplicate participant userId is not allowed: ${participant.userId}`,
        );
      }
      seenUsers.add(participant.userId);
    }

    let splits: CalculatedSplit[];
    switch (splitType) {
      case SplitType.EQUAL:
        splits = this.calculateEqualSplits(totalPaise, participants);
        break;
      case SplitType.EXACT:
        splits = this.calculateExactSplits(totalPaise, participants);
        break;
      case SplitType.PERCENTAGE:
        splits = this.calculatePercentageSplits(totalPaise, participants);
        break;
      default:
        throw new BadRequestException(`Unsupported splitType: ${splitType}`);
    }

    return {
      totalPaise,
      formattedTotal: formatPaiseToMoney(totalPaise),
      splits,
    };
  }

  private calculateEqualSplits(
    totalPaise: number,
    participants: ExpenseParticipantDto[],
  ): CalculatedSplit[] {
    const count = participants.length;
    const baseShare = Math.floor(totalPaise / count);
    const remainder = totalPaise % count;

    // Sort deterministically by userId ascending (ASCII comparison)
    const sorted = [...participants].sort((a, b) =>
      a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
    );

    return sorted.map((participant, index) => {
      const amountPaise = index < remainder ? baseShare + 1 : baseShare;
      return {
        userId: participant.userId,
        amountPaise,
        amountOwed: formatPaiseToMoney(amountPaise),
        percentage: null,
      };
    });
  }

  private calculateExactSplits(
    totalPaise: number,
    participants: ExpenseParticipantDto[],
  ): CalculatedSplit[] {
    let sumPaise = 0;
    const results: CalculatedSplit[] = [];

    for (const participant of participants) {
      if (
        participant.amount === undefined ||
        participant.amount === null ||
        String(participant.amount).trim() === ''
      ) {
        throw new BadRequestException(
          `Exact split requires amount for participant ${participant.userId}`,
        );
      }

      const sharePaise = parseMoneyToPaise(
        participant.amount,
        `participants[${participant.userId}].amount`,
      );
      sumPaise += sharePaise;

      results.push({
        userId: participant.userId,
        amountPaise: sharePaise,
        amountOwed: formatPaiseToMoney(sharePaise),
        percentage: null,
      });
    }

    if (sumPaise !== totalPaise) {
      throw new BadRequestException(
        `Splits total (${formatPaiseToMoney(sumPaise)}) does not match expense amount (${formatPaiseToMoney(totalPaise)})`,
      );
    }

    return results.sort((a, b) =>
      a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
    );
  }

  private calculatePercentageSplits(
    totalPaise: number,
    participants: ExpenseParticipantDto[],
  ): CalculatedSplit[] {
    let totalBps = 0;
    const intermediate: Array<{
      userId: string;
      bps: number;
      floorPaise: number;
      remainder: number;
    }> = [];

    for (const participant of participants) {
      if (
        participant.percentage === undefined ||
        participant.percentage === null
      ) {
        throw new BadRequestException(
          `Percentage split requires percentage for participant ${participant.userId}`,
        );
      }

      const bps = parsePercentageToBps(
        participant.percentage,
        `participants[${participant.userId}].percentage`,
      );
      totalBps += bps;

      const product = BigInt(totalPaise) * BigInt(bps);
      const floorPaise = Number(product / 10000n);
      const remainder = Number(product % 10000n);

      intermediate.push({
        userId: participant.userId,
        bps,
        floorPaise,
        remainder,
      });
    }

    if (totalBps !== 10000) {
      throw new BadRequestException(
        `Percentages total (${formatPaiseToMoney(totalBps)}%) must equal 100.00%`,
      );
    }

    const allocated = intermediate.reduce(
      (acc, item) => acc + item.floorPaise,
      0,
    );
    const leftoverPaise = totalPaise - allocated;

    // Distribute remaining paise by largest fractional remainder, tie-break by sorted userId ascending
    const ranked = [...intermediate].sort((a, b) => {
      if (b.remainder !== a.remainder) {
        return b.remainder - a.remainder;
      }
      return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
    });

    const bonusUsers = new Set<string>(
      ranked.slice(0, leftoverPaise).map((item) => item.userId),
    );

    return intermediate
      .map((item) => {
        const amountPaise =
          item.floorPaise + (bonusUsers.has(item.userId) ? 1 : 0);
        return {
          userId: item.userId,
          amountPaise,
          amountOwed: formatPaiseToMoney(amountPaise),
          percentage: formatBpsToPercentageString(item.bps),
        };
      })
      .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  }
}
