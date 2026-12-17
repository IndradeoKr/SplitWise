import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import { DataType, newDb } from 'pg-mem';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import jwtConfig from '../src/config/jwt.config';
import { InitialSchema1700000000000 } from '../src/database/migrations/1700000000000-InitialSchema';
import { AuthModule } from '../src/modules/auth/auth.module';
import { BalancesModule } from '../src/modules/balances/balances.module';
import { ExpenseAuditLog } from '../src/modules/expenses/entities/expense-audit-log.entity';
import { ExpenseSplit } from '../src/modules/expenses/entities/expense-split.entity';
import { Expense } from '../src/modules/expenses/entities/expense.entity';
import { ExpensesModule } from '../src/modules/expenses/expenses.module';
import { ExpensesService } from '../src/modules/expenses/expenses.service';
import { GroupMember } from '../src/modules/groups/entities/group-member.entity';
import { Group } from '../src/modules/groups/entities/group.entity';
import { GroupsModule } from '../src/modules/groups/groups.module';
import { Notification } from '../src/modules/notifications/entities/notification.entity';
import { NotificationsModule } from '../src/modules/notifications/notifications.module';
import { Settlement } from '../src/modules/settlements/entities/settlement.entity';
import { SettlementsModule } from '../src/modules/settlements/settlements.module';
import { User } from '../src/modules/users/entities/user.entity';
import { UsersModule } from '../src/modules/users/users.module';

describe('Splitwise Backend End-to-End Integration Checklist (pg-mem + TypeORM)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let expensesService: ExpensesService;

  const entities = [
    User,
    Group,
    GroupMember,
    Expense,
    ExpenseSplit,
    ExpenseAuditLog,
    Settlement,
    Notification,
  ];

  let indradeo: { id: string; token: string; cookie: string };
  let ayush: { id: string; token: string; cookie: string };
  let rahul: { id: string; token: string; cookie: string };
  let outsider: { id: string; token: string; cookie: string };
  let goaGroupId: string;

  beforeAll(async () => {
    process.env.THROTTLE_LOGIN_LIMIT = '100';

    const db = newDb({ autoCreateForeignKeyIndices: true });
    db.public.registerFunction({
      name: 'current_database',
      returns: DataType.text,
      implementation: () => 'splitwise_test',
    });
    db.public.registerFunction({
      name: 'version',
      returns: DataType.text,
      implementation: () => 'PostgreSQL 16.0',
    });
    db.public.registerFunction({
      name: 'uuid_generate_v4',
      returns: DataType.uuid,
      implementation: () => randomUUID(),
      impure: true,
    });
    db.public.registerFunction({
      name: 'obj_description',
      args: [DataType.regclass, DataType.text],
      returns: DataType.text,
      implementation: () => null,
    });
    db.registerExtension('uuid-ossp', (schema) => {
      schema.registerFunction({
        name: 'uuid_generate_v4',
        returns: DataType.uuid,
        implementation: () => randomUUID(),
        impure: true,
      });
    });

    dataSource = await db.adapters.createTypeormDataSource({
      type: 'postgres',
      entities,
      migrations: [InitialSchema1700000000000],
      synchronize: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();

    // Enable true multi-query ACID rollback in pg-mem using O(1) immutable backups
    const origCreateQueryRunner = dataSource.createQueryRunner.bind(dataSource);
    dataSource.createQueryRunner = (mode?: 'master' | 'slave') => {
      const qr = origCreateQueryRunner(mode);
      const backups: Array<{ restore: () => void }> = [];
      const origStart = qr.startTransaction.bind(qr);
      const origCommit = qr.commitTransaction.bind(qr);
      const origRollback = qr.rollbackTransaction.bind(qr);

      qr.startTransaction = async (isolationLevel?: any) => {
        backups.push(db.backup());
        return origStart(isolationLevel);
      };
      qr.commitTransaction = async () => {
        backups.pop();
        return origCommit();
      };
      qr.rollbackTransaction = async () => {
        const snapshot = backups.pop();
        const res = await origRollback();
        if (snapshot) {
          snapshot.restore();
        }
        return res;
      };
      return qr;
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [jwtConfig],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        TypeOrmModule.forRootAsync({
          useFactory: () => ({
            type: 'postgres',
            entities,
            synchronize: false,
          }),
          dataSourceFactory: async () => dataSource,
        }),
        AuthModule,
        UsersModule,
        GroupsModule,
        ExpensesModule,
        BalancesModule,
        SettlementsModule,
        NotificationsModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    expensesService = moduleFixture.get<ExpensesService>(ExpensesService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function registerUser(name: string, email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name,
        email,
        password: 'Password123!',
      })
      .expect(201);

    expect(res.body.user).toBeDefined();
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.accessToken).toBeDefined();

    const setCookieHeader = res.headers['set-cookie'];
    expect(setCookieHeader).toBeDefined();
    const rawCookie = Array.isArray(setCookieHeader)
      ? setCookieHeader[0]
      : setCookieHeader;
    expect(rawCookie).toContain('access_token=');
    expect(rawCookie).toContain('HttpOnly');

    return {
      id: res.body.user.id as string,
      token: res.body.accessToken as string,
      cookie: rawCookie.split(';')[0],
    };
  }

  it('registers users, supports HttpOnly cookie + Bearer auth, and creates group with members', async () => {
    indradeo = await registerUser('Indradeo', 'indra@example.com');
    ayush = await registerUser('Ayush', 'ayush@example.com');
    rahul = await registerUser('Rahul', 'rahul@example.com');
    outsider = await registerUser('Outsider', 'outsider@example.com');

    // Duplicate registration rejected with 409
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Duplicate',
        email: 'indra@example.com',
        password: 'Password123!',
      })
      .expect(409);

    // Login works and returns 200 + cookie
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'indra@example.com',
        password: 'Password123!',
      })
      .expect(200);
    expect(loginRes.body.user.email).toBe('indra@example.com');
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    // Auth /me works with HttpOnly cookie alone
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', [indradeo.cookie])
      .expect(200);
    expect(meRes.body.id).toBe(indradeo.id);
    expect(meRes.body.passwordHash).toBeUndefined();

    // User search works
    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/users/search?q=ayush')
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(searchRes.body).toHaveLength(1);
    expect(searchRes.body[0].email).toBe('ayush@example.com');

    // Create group -> creator added in transaction
    const groupRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({ name: 'Goa Trip', currency: 'inr' })
      .expect(201);

    expect(groupRes.body.currency).toBe('INR');
    expect(groupRes.body.members).toHaveLength(1);
    goaGroupId = groupRes.body.id;

    // Add Ayush by email & Rahul by userId
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/members`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({ email: 'ayush@example.com' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/members`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({ userId: rahul.id })
      .expect(201);

    // Duplicate member rejected with 409
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/members`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({ userId: rahul.id })
      .expect(409);

    // Outsider cannot view group
    await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(403);
  });

  it('Checklist #1: ₹100 / 3 deterministic paise rounding across group members', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Cab from Airport',
        amount: '100.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [
          { userId: rahul.id },
          { userId: indradeo.id },
          { userId: ayush.id },
        ],
      })
      .expect(201);

    const sortedIds = [indradeo.id, ayush.id, rahul.id].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );

    expect(res.body.splits).toHaveLength(3);
    expect(res.body.splits[0].userId).toBe(sortedIds[0]);
    expect(res.body.splits[0].amountOwed).toBe('33.34');
    expect(res.body.splits[1].userId).toBe(sortedIds[1]);
    expect(res.body.splits[1].amountOwed).toBe('33.33');
    expect(res.body.splits[2].userId).toBe(sortedIds[2]);
    expect(res.body.splits[2].amountOwed).toBe('33.33');

    // Clean up this test expense via soft-delete so subsequent ledger math starts fresh
    await request(app.getHttpServer())
      .delete(`/api/v1/expenses/${res.body.id}`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
  });

  it('Checklist #2, #3, #4, #5: rejects mismatched exact splits, duplicate participants, non-member creator, and outside payer', async () => {
    // #2: Exact splits not totaling expense
    const mismatchRes = await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Invalid Exact Dinner',
        amount: '900.00',
        paidBy: indradeo.id,
        splitType: 'EXACT',
        participants: [
          { userId: indradeo.id, amount: '200.00' },
          { userId: ayush.id, amount: '300.00' },
          { userId: rahul.id, amount: '300.00' },
        ],
      })
      .expect(400);
    expect(mismatchRes.body.message).toContain(
      'Splits total (800.00) does not match expense amount (900.00)',
    );

    // #3: Duplicate participants
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Duplicate Participant Expense',
        amount: '600.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [{ userId: indradeo.id }, { userId: indradeo.id }],
      })
      .expect(400);

    // #4: Non-member creating expense -> 403 Forbidden
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({
        description: 'Outsider Expense',
        amount: '300.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [{ userId: indradeo.id }],
      })
      .expect(403);

    // #5: Payer outside group -> 400 Bad Request
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Outside Payer Expense',
        amount: '300.00',
        paidBy: outsider.id,
        splitType: 'EQUAL',
        participants: [{ userId: indradeo.id }, { userId: ayush.id }],
      })
      .expect(400);
  });

  it('Checklist #6: rolls back entire transaction so Expense is NOT persisted when split persistence fails', async () => {
    const beforeList = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(beforeList.body).toHaveLength(0);

    const spy = jest
      .spyOn(expensesService, 'persistSplits')
      .mockRejectedValueOnce(new Error('Simulated DB split persistence failure'));

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Should Rollback Completely',
        amount: '900.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [
          { userId: indradeo.id },
          { userId: ayush.id },
          { userId: rahul.id },
        ],
      })
      .expect(500);

    spy.mockRestore();

    const afterList = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(afterList.body).toHaveLength(0);
  });

  it('Checklist #7: edits and deletes expenses atomically with audit logs and immediate balance recalculation', async () => {
    // Create ₹600 EQUAL expense paid by Indradeo
    const createRes = await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Beach Lunch',
        amount: '600.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [
          { userId: indradeo.id },
          { userId: ayush.id },
          { userId: rahul.id },
        ],
      })
      .expect(201);

    const expenseId = createRes.body.id;

    // Edit expense to ₹900 EXACT split (200, 300, 400)
    await request(app.getHttpServer())
      .patch(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Beach Lunch + Drinks',
        amount: '900.00',
        splitType: 'EXACT',
        participants: [
          { userId: indradeo.id, amount: '200.00' },
          { userId: ayush.id, amount: '300.00' },
          { userId: rahul.id, amount: '400.00' },
        ],
      })
      .expect(200);

    // Check balances reflect updated 900.00 (Indradeo net +700.00, Ayush -300.00, Rahul -400.00)
    const balAfterEdit = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/balances`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);

    const indraBal = balAfterEdit.body.memberBalances.find(
      (m: any) => m.userId === indradeo.id,
    );
    const ayushBal = balAfterEdit.body.memberBalances.find(
      (m: any) => m.userId === ayush.id,
    );
    const rahulBal = balAfterEdit.body.memberBalances.find(
      (m: any) => m.userId === rahul.id,
    );
    expect(indraBal.netBalance).toBe('700.00');
    expect(ayushBal.netBalance).toBe('-300.00');
    expect(rahulBal.netBalance).toBe('-400.00');

    // Soft-delete the expense
    await request(app.getHttpServer())
      .delete(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);

    // Verify audit trail has CREATE, UPDATE, DELETE
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(detailRes.body.deletedAt).not.toBeNull();
    expect(detailRes.body.auditLogs.map((l: any) => l.action)).toEqual([
      'CREATE',
      'UPDATE',
      'DELETE',
    ]);

    // Balances return to 0.00 after delete
    const balAfterDelete = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/balances`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    for (const member of balAfterDelete.body.memberBalances) {
      expect(member.netBalance).toBe('0.00');
    }
  });

  it('Checklist #8 & #9: supports partial and full settlements, rejects over-settlement, and enforces idempotency on duplicate requests', async () => {
    // Indradeo pays ₹900 EQUAL across Indradeo, Ayush, Rahul => Ayush owes 300, Rahul owes 300
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Dinner',
        amount: '900.00',
        paidBy: indradeo.id,
        splitType: 'EQUAL',
        participants: [
          { userId: indradeo.id },
          { userId: ayush.id },
          { userId: rahul.id },
        ],
      })
      .expect(201);

    // Partial settlement: Ayush pays ₹100.00 to Indradeo
    const partialRes = await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .set('Idempotency-Key', 'idem-ayush-partial-1')
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '100.00',
        note: 'Partial UPI',
      })
      .expect(201);

    // Checklist #9a: Duplicate request with SAME Idempotency-Key returns same settlement without double-counting
    const replayRes = await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .set('Idempotency-Key', 'idem-ayush-partial-1')
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '100.00',
        note: 'Partial UPI',
      })
      .expect(201);
    expect(replayRes.body.id).toBe(partialRes.body.id);

    // Checklist #9b: Same Idempotency-Key with DIFFERENT amount -> 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .set('Idempotency-Key', 'idem-ayush-partial-1')
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '150.00',
      })
      .expect(409);

    // Verify Ayush now owes 200.00 (-200.00)
    const midBal = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/balances`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .expect(200);
    const ayushMid = midBal.body.memberBalances.find(
      (m: any) => m.userId === ayush.id,
    );
    expect(ayushMid.netBalance).toBe('-200.00');

    // Over-settlement attempt (250.00 > 200.00 remaining) -> 400 Bad Request
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '250.00',
      })
      .expect(400);

    // Full settlement of remaining ₹200.00 by Ayush
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '200.00',
        idempotencyKey: 'idem-ayush-full-2',
      })
      .expect(201);

    // Checklist #9c: Duplicate settlement WITHOUT idempotency key after debt is 0 -> rejected with 400
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .send({
        paidBy: ayush.id,
        paidTo: indradeo.id,
        amount: '200.00',
      })
      .expect(400);

    // Settle Rahul's ₹300.00 as well so everyone is back at 0.00
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/settlements`)
      .set('Authorization', `Bearer ${rahul.token}`)
      .send({
        paidBy: rahul.id,
        paidTo: indradeo.id,
        amount: '300.00',
      })
      .expect(201);
  });

  it('Checklist #10: handles multiple expenses with different payers, percentage splits, debt simplification, user summaries, and notifications', async () => {
    // Expense 1: Indradeo pays ₹1000 PERCENTAGE (50% Ayush = 500, 30% Rahul = 300, 20% Indradeo = 200)
    // Net after Exp 1: Indradeo +800, Ayush -500, Rahul -300
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .send({
        description: 'Hotel Booking',
        amount: '1000.00',
        paidBy: indradeo.id,
        splitType: 'PERCENTAGE',
        participants: [
          { userId: indradeo.id, percentage: 20 },
          { userId: ayush.id, percentage: 50 },
          { userId: rahul.id, percentage: 30 },
        ],
      })
      .expect(201);

    // Expense 2: Ayush pays ₹600 EQUAL (200 each)
    // Net change from Exp 2: Indradeo -200, Ayush +400, Rahul -200
    // Combined Net: Indradeo +600, Ayush -100, Rahul -500
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .send({
        description: 'Water Sports',
        amount: '600.00',
        paidBy: ayush.id,
        splitType: 'EQUAL',
        participants: [
          { userId: indradeo.id },
          { userId: ayush.id },
          { userId: rahul.id },
        ],
      })
      .expect(201);

    // Expense 3: Rahul pays ₹300 EXACT (Indradeo 300, Ayush 0, Rahul 0)
    // Net change from Exp 3: Indradeo -300, Ayush 0, Rahul +300
    // Final Net: Indradeo +300.00, Ayush -100.00, Rahul -200.00
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${goaGroupId}/expenses`)
      .set('Authorization', `Bearer ${rahul.token}`)
      .send({
        description: 'Souvenir for Indradeo',
        amount: '300.00',
        paidBy: rahul.id,
        splitType: 'EXACT',
        participants: [
          { userId: indradeo.id, amount: '300.00' },
          { userId: ayush.id, amount: '0.00' },
          { userId: rahul.id, amount: '0.00' },
        ],
      })
      .expect(201);

    const groupBalRes = await request(app.getHttpServer())
      .get(`/api/v1/groups/${goaGroupId}/balances`)
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);

    const findNet = (uid: string) =>
      groupBalRes.body.memberBalances.find((m: any) => m.userId === uid)
        .netBalance;

    expect(findNet(indradeo.id)).toBe('300.00');
    expect(findNet(ayush.id)).toBe('-100.00');
    expect(findNet(rahul.id)).toBe('-200.00');

    // Simplified transfers: Rahul -> Indradeo (200.00), Ayush -> Indradeo (100.00)
    expect(groupBalRes.body.simplifiedTransfers).toEqual([
      {
        fromUserId: rahul.id,
        fromUserName: 'Rahul',
        toUserId: indradeo.id,
        toUserName: 'Indradeo',
        amount: '200.00',
      },
      {
        fromUserId: ayush.id,
        fromUserName: 'Ayush',
        toUserId: indradeo.id,
        toUserName: 'Indradeo',
        amount: '100.00',
      },
    ]);

    // Check GET /groups includes memberCount and myNetBalance
    const myGroupsRes = await request(app.getHttpServer())
      .get('/api/v1/groups')
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(myGroupsRes.body[0].memberCount).toBe(3);
    expect(myGroupsRes.body[0].myNetBalance).toBe('300.00');

    // Check GET /users/me/balances
    const myOverallBal = await request(app.getHttpServer())
      .get('/api/v1/users/me/balances')
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(myOverallBal.body.totalsByCurrency.INR.netBalance).toBe('300.00');
    expect(myOverallBal.body.totalsByCurrency.INR.totalReceivable).toBe('300.00');
    expect(myOverallBal.body.totalsByCurrency.INR.totalOwed).toBe('0.00');

    // Check GET /users/me/settlements
    const mySettlements = await request(app.getHttpServer())
      .get('/api/v1/users/me/settlements')
      .set('Authorization', `Bearer ${indradeo.token}`)
      .expect(200);
    expect(mySettlements.body.length).toBe(3);

    // Check P2 Notifications for Ayush
    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ayush.token}`)
      .expect(200);
    expect(notifRes.body.unreadCount).toBeGreaterThan(0);
    expect(notifRes.body.items.length).toBeGreaterThan(0);

    const firstNotifId = notifRes.body.items[0].id;
    const readOneRes = await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${ayush.token}`)
      .expect(200);
    expect(readOneRes.body.isRead).toBe(true);

    const readAllRes = await request(app.getHttpServer())
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${ayush.token}`)
      .expect(200);
    expect(readAllRes.body.updated).toBeGreaterThanOrEqual(0);
  });
});
