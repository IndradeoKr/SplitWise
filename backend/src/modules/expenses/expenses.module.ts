import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroupMember } from '../groups/entities/group-member.entity';
import { Group } from '../groups/entities/group.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { ExpenseAuditLog } from './entities/expense-audit-log.entity';
import { ExpenseSplit } from './entities/expense-split.entity';
import { Expense } from './entities/expense.entity';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { SplitCalculatorService } from './split-calculator.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Expense,
      ExpenseSplit,
      ExpenseAuditLog,
      Group,
      GroupMember,
    ]),
    NotificationsModule,
  ],
  controllers: [ExpensesController],
  providers: [ExpensesService, SplitCalculatorService],
  exports: [ExpensesService, SplitCalculatorService, TypeOrmModule],
})
export class ExpensesModule {}
