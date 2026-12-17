import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TYPE "expenses_split_type_enum" AS ENUM ('EQUAL', 'EXACT', 'PERCENTAGE')
    `);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(100) NOT NULL,
        "email" character varying(255) NOT NULL,
        "password_hash" character varying(255) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "groups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(150) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'INR',
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_groups_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_groups_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "group_members" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "group_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_group_members_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_group_members_group_user" UNIQUE ("group_id", "user_id"),
        CONSTRAINT "FK_group_members_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_group_members_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "expenses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "group_id" uuid NOT NULL,
        "paid_by" uuid NOT NULL,
        "description" character varying(255) NOT NULL,
        "amount" numeric(14,2) NOT NULL,
        "split_type" "expenses_split_type_enum" NOT NULL,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_expenses_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_expenses_amount_positive" CHECK ("amount" > 0),
        CONSTRAINT "FK_expenses_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_expenses_paid_by" FOREIGN KEY ("paid_by") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "expense_splits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "expense_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "amount_owed" numeric(14,2) NOT NULL,
        "percentage" numeric(5,2),
        CONSTRAINT "PK_expense_splits_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_expense_splits_expense_user" UNIQUE ("expense_id", "user_id"),
        CONSTRAINT "CHK_expense_splits_amount_non_negative" CHECK ("amount_owed" >= 0),
        CONSTRAINT "FK_expense_splits_expense_id" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_expense_splits_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "expense_audit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "expense_id" uuid NOT NULL,
        "action" character varying(20) NOT NULL,
        "changed_by" uuid NOT NULL,
        "previous_state" jsonb,
        "new_state" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_expense_audit_logs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_expense_audit_logs_expense_id" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_expense_audit_logs_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "settlements" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "group_id" uuid NOT NULL,
        "paid_by" uuid NOT NULL,
        "paid_to" uuid NOT NULL,
        "amount" numeric(14,2) NOT NULL,
        "idempotency_key" character varying(128),
        "note" character varying(255),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_settlements_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_settlements_group_idempotency_key" UNIQUE ("group_id", "idempotency_key"),
        CONSTRAINT "CHK_settlements_amount_positive" CHECK ("amount" > 0),
        CONSTRAINT "CHK_settlements_distinct_parties" CHECK ("paid_by" <> "paid_to"),
        CONSTRAINT "FK_settlements_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_settlements_paid_by" FOREIGN KEY ("paid_by") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_settlements_paid_to" FOREIGN KEY ("paid_to") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "group_id" uuid,
        "type" character varying(50) NOT NULL,
        "title" character varying(200) NOT NULL,
        "message" text NOT NULL,
        "metadata" jsonb,
        "is_read" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_notifications_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_notifications_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE
      )
    `);

    // Required performance indexes (Section 11)
    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_group_created_at" ON "expenses" ("group_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expense_splits_expense_id" ON "expense_splits" ("expense_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expense_splits_user_id" ON "expense_splits" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_settlements_group_created_at" ON "settlements" ("group_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_group_members_user_group" ON "group_members" ("user_id", "group_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expense_audit_logs_expense_id" ON "expense_audit_logs" ("expense_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_user_created_at" ON "notifications" ("user_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_user_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_expense_audit_logs_expense_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_group_members_user_group"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_settlements_group_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_expense_splits_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_expense_splits_expense_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_expenses_group_created_at"`);

    await queryRunner.query(`DROP TABLE IF EXISTS "notifications"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "settlements"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expense_audit_logs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expense_splits"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expenses"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "group_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "groups"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "expenses_split_type_enum"`);
  }
}
