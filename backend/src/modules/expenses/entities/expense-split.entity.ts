import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Expense } from './expense.entity';

@Entity('expense_splits')
@Unique('UQ_expense_splits_expense_user', ['expenseId', 'userId'])
@Index('IDX_expense_splits_expense_id', ['expenseId'])
@Index('IDX_expense_splits_user_id', ['userId'])
@Check('CHK_expense_splits_amount_non_negative', '"amount_owed" >= 0')
export class ExpenseSplit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'expense_id', type: 'uuid' })
  expenseId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'amount_owed', type: 'numeric', precision: 14, scale: 2 })
  amountOwed: string;

  @Column({
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    default: null,
  })
  percentage: string | null;

  @ManyToOne(() => Expense, (expense) => expense.splits, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expense_id' })
  expense: Expense;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
