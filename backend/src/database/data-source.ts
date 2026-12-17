import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { ExpenseAuditLog } from '../modules/expenses/entities/expense-audit-log.entity';
import { ExpenseSplit } from '../modules/expenses/entities/expense-split.entity';
import { Expense } from '../modules/expenses/entities/expense.entity';
import { GroupMember } from '../modules/groups/entities/group-member.entity';
import { Group } from '../modules/groups/entities/group.entity';
import { Notification } from '../modules/notifications/entities/notification.entity';
import { Settlement } from '../modules/settlements/entities/settlement.entity';
import { User } from '../modules/users/entities/user.entity';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || process.env.DATABASE_HOST || 'localhost',
  port: parseInt(
    process.env.DB_PORT || process.env.DATABASE_PORT || '5432',
    10,
  ),
  username:
    process.env.DB_USERNAME || process.env.DATABASE_USER || 'postgres',
  password:
    process.env.DB_PASSWORD || process.env.DATABASE_PASSWORD || 'postgres',
  database:
    process.env.DB_NAME ||
    process.env.DB_DATABASE ||
    process.env.DATABASE_NAME ||
    'splitwise',
  synchronize: false,
  logging: process.env.DB_LOGGING === 'true',
  ssl:
    process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  entities: [
    User,
    Group,
    GroupMember,
    Expense,
    ExpenseSplit,
    ExpenseAuditLog,
    Settlement,
    Notification,
  ],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
});
