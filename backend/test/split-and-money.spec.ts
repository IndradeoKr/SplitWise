import { BadRequestException } from '@nestjs/common';
import {
  formatPaiseToMoney,
  parseMoneyToPaise,
  parsePercentageToBps,
  parsePositiveMoneyToPaise,
} from '../src/common/utils/money.util';
import { BalancesService } from '../src/modules/balances/balances.service';
import { SplitType } from '../src/modules/expenses/entities/expense.entity';
import { SplitCalculatorService } from '../src/modules/expenses/split-calculator.service';

describe('Money Utils, SplitCalculatorService & Debt Simplification (Unit)', () => {
  let calculator: SplitCalculatorService;
  let balancesService: BalancesService;

  beforeEach(() => {
    calculator = new SplitCalculatorService();
    balancesService = new BalancesService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  });

  describe('Strict Integer Minor-Unit Money Utilities', () => {
    it('parses decimal strings accurately into integer paise without floating-point drift', () => {
      expect(parseMoneyToPaise('0')).toBe(0);
      expect(parseMoneyToPaise('0.00')).toBe(0);
      expect(parseMoneyToPaise('19.99')).toBe(1999);
      expect(parseMoneyToPaise('100.1')).toBe(10010);
      expect(parseMoneyToPaise('900.00')).toBe(90000);
      expect(formatPaiseToMoney(90000)).toBe('900.00');
      expect(formatPaiseToMoney(-3334)).toBe('-33.34');
      expect(formatPaiseToMoney(5)).toBe('0.05');
    });

    it('rejects negative, zero (when positive required), or >2 decimal inputs', () => {
      expect(() => parsePositiveMoneyToPaise('0.00')).toThrow(
        BadRequestException,
      );
      expect(() => parseMoneyToPaise('-10.00')).toThrow(BadRequestException);
      expect(() => parseMoneyToPaise('10.123')).toThrow(BadRequestException);
      expect(() => parseMoneyToPaise('abc')).toThrow(BadRequestException);
    });

    it('parses percentages into basis points without floating-point errors', () => {
      expect(parsePercentageToBps(19.99)).toBe(1999);
      expect(parsePercentageToBps(33.34)).toBe(3334);
      expect(parsePercentageToBps(100)).toBe(10000);
      expect(() => parsePercentageToBps(100.01)).toThrow(BadRequestException);
      expect(() => parsePercentageToBps(-1)).toThrow(BadRequestException);
    });
  });

  describe('Checklist #1, #2, #3 & P1 Percentage Splits', () => {
    const u1 = '00000000-0000-4000-8000-000000000001';
    const u2 = '00000000-0000-4000-8000-000000000002';
    const u3 = '00000000-0000-4000-8000-000000000003';

    it('Checklist #1: deterministically splits ₹100.00 / 3 into 33.34, 33.33, 33.33 by sorted userId regardless of input order', () => {
      const forwardOrder = calculator.calculateSplits(
        '100.00',
        SplitType.EQUAL,
        [{ userId: u1 }, { userId: u2 }, { userId: u3 }],
      );
      const reverseOrder = calculator.calculateSplits(
        '100.00',
        SplitType.EQUAL,
        [{ userId: u3 }, { userId: u1 }, { userId: u2 }],
      );

      expect(forwardOrder.splits).toEqual([
        { userId: u1, amountPaise: 3334, amountOwed: '33.34', percentage: null },
        { userId: u2, amountPaise: 3333, amountOwed: '33.33', percentage: null },
        { userId: u3, amountPaise: 3333, amountOwed: '33.33', percentage: null },
      ]);
      expect(reverseOrder.splits).toEqual(forwardOrder.splits);
    });

    it('Checklist #2: rejects EXACT splits that do not sum to expense total', () => {
      expect(() =>
        calculator.calculateSplits('900.00', SplitType.EXACT, [
          { userId: u1, amount: '200.00' },
          { userId: u2, amount: '300.00' },
          { userId: u3, amount: '300.00' },
        ]),
      ).toThrow('Splits total (800.00) does not match expense amount (900.00)');
    });

    it('Checklist #3: rejects duplicate participants', () => {
      expect(() =>
        calculator.calculateSplits('900.00', SplitType.EQUAL, [
          { userId: u1 },
          { userId: u1 },
        ]),
      ).toThrow(BadRequestException);
    });

    it('allocates P1 PERCENTAGE splits accurately including remainder basis points', () => {
      const exactPct = calculator.calculateSplits(
        '900.00',
        SplitType.PERCENTAGE,
        [
          { userId: u1, percentage: 20 },
          { userId: u2, percentage: 30 },
          { userId: u3, percentage: 50 },
        ],
      );
      expect(exactPct.splits.map((s) => s.amountOwed)).toEqual([
        '180.00',
        '270.00',
        '450.00',
      ]);

      const unevenPct = calculator.calculateSplits(
        '100.00',
        SplitType.PERCENTAGE,
        [
          { userId: u3, percentage: 33.33 },
          { userId: u2, percentage: 33.33 },
          { userId: u1, percentage: 33.34 },
        ],
      );
      expect(unevenPct.splits).toEqual([
        {
          userId: u1,
          amountPaise: 3334,
          amountOwed: '33.34',
          percentage: '33.34',
        },
        {
          userId: u2,
          amountPaise: 3333,
          amountOwed: '33.33',
          percentage: '33.33',
        },
        {
          userId: u3,
          amountPaise: 3333,
          amountOwed: '33.33',
          percentage: '33.33',
        },
      ]);

      expect(() =>
        calculator.calculateSplits('100.00', SplitType.PERCENTAGE, [
          { userId: u1, percentage: 50 },
          { userId: u2, percentage: 49.99 },
        ]),
      ).toThrow(BadRequestException);
    });
  });

  describe('P2 Debt Simplification (Min-Cash-Flow)', () => {
    it('simplifies transitive debt chains (A -> B -> C becomes single transfer A -> C)', () => {
      // Suppose A owes B 300, and B owes C 300 => net(A) = -30000, net(B) = 0, net(C) = +30000
      const transfers = balancesService.simplifyDebts([
        { userId: 'u-a', name: 'Ayush', netPaise: -30000 },
        { userId: 'u-b', name: 'Rahul', netPaise: 0 },
        { userId: 'u-c', name: 'Indradeo', netPaise: 30000 },
      ]);

      expect(transfers).toEqual([
        {
          fromUserId: 'u-a',
          fromUserName: 'Ayush',
          toUserId: 'u-c',
          toUserName: 'Indradeo',
          amount: '300.00',
        },
      ]);
    });
  });
});
