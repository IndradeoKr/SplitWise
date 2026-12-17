import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Group } from '../../groups/entities/group.entity';
import { User } from '../../users/entities/user.entity';

@Entity('settlements')
@Index('IDX_settlements_group_created_at', ['groupId', 'createdAt'])
@Unique('UQ_settlements_group_idempotency_key', ['groupId', 'idempotencyKey'])
@Check('CHK_settlements_amount_positive', '"amount" > 0')
@Check('CHK_settlements_distinct_parties', '"paid_by" <> "paid_to"')
export class Settlement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'group_id', type: 'uuid' })
  groupId: string;

  @Column({ name: 'paid_by', type: 'uuid' })
  paidBy: string;

  @Column({ name: 'paid_to', type: 'uuid' })
  paidTo: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: string;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 128,
    nullable: true,
    default: null,
  })
  idempotencyKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group: Group;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'paid_by' })
  paidByUser: User;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'paid_to' })
  paidToUser: User;
}
