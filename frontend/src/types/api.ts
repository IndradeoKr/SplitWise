export interface UserDto {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: UserDto;
}

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENTAGE';

export interface CurrencyTotalsDto {
  totalPaid: string;
  totalShare: string;
  totalOwed: string;
  totalReceivable: string;
  netBalance: string;
}

export interface SimplifiedTransferDto {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: string;
}

export interface UserBalanceGroupDto {
  groupId: string;
  groupName: string;
  currency: string;
  netBalance: string;
  simplifiedTransfers: SimplifiedTransferDto[];
}

export interface MyBalancesResponse {
  totalsByCurrency: Record<string, CurrencyTotalsDto>;
  groups: UserBalanceGroupDto[];
}

export interface GroupSummaryDto {
  id: string;
  name: string;
  currency: string;
  createdBy: string;
  createdAt: string;
  memberCount: number;
  myNetBalance: string;
}

export interface GroupMemberDto {
  id: string;
  groupId?: string;
  userId: string;
  joinedAt: string;
  user: UserDto;
}

export interface GroupDetailDto {
  id: string;
  name: string;
  currency: string;
  createdBy: string;
  createdAt: string;
  members: GroupMemberDto[];
}

export interface CreateGroupPayload {
  name: string;
  currency?: string;
}

export interface AddGroupMemberPayload {
  email?: string;
  userId?: string;
}

export interface ExpenseParticipantInput {
  userId: string;
  amount?: string;
  percentage?: number;
}

export interface CreateExpensePayload {
  description: string;
  amount: string;
  paidBy: string;
  splitType: SplitType;
  participants: ExpenseParticipantInput[];
}

export type UpdateExpensePayload = Partial<CreateExpensePayload>;

export interface ExpenseSplitDto {
  id?: string;
  userId: string;
  user?: UserDto;
  amountOwed: string;
  percentage?: number | string | null;
}

export interface ExpenseAuditLogDto {
  id: string;
  expenseId?: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | string;
  changedBy?: string;
  performedBy?: string;
  changedByUser?: UserDto;
  performedByUser?: UserDto;
  user?: UserDto;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  createdAt: string;
}

export interface ExpenseResponseDto {
  id: string;
  groupId: string;
  description: string;
  amount: string;
  paidBy: string;
  paidByUser?: UserDto;
  splitType: SplitType;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
  splits: ExpenseSplitDto[];
}

export interface ExpenseDetailDto extends ExpenseResponseDto {
  auditLogs: ExpenseAuditLogDto[];
}

export interface MemberBalanceDto {
  userId: string;
  name: string;
  email: string;
  totalPaid: string;
  totalOwed: string;
  settlementsPaid: string;
  settlementsReceived: string;
  netBalance: string;
}

export interface GroupBalancesResponse {
  groupId: string;
  currency: string;
  memberBalances: MemberBalanceDto[];
  simplifiedTransfers: SimplifiedTransferDto[];
}

export interface CreateSettlementPayload {
  paidBy: string;
  paidTo: string;
  amount: string;
  idempotencyKey?: string;
  note?: string;
}

export interface SettlementResponseDto {
  id: string;
  groupId: string;
  groupName?: string;
  currency?: string;
  paidBy: string;
  paidByUser?: UserDto;
  paidTo: string;
  paidToUser?: UserDto;
  amount: string;
  note?: string | null;
  idempotencyKey?: string | null;
  createdAt: string;
}

export interface NotificationDto {
  id: string;
  userId?: string;
  type: string;
  title?: string;
  message: string;
  groupId?: string | null;
  referenceId?: string | null;
  metadata?: Record<string, unknown> | null;
  isRead?: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationsResponse {
  unreadCount: number;
  items: NotificationDto[];
}

export interface ApiErrorPayload {
  statusCode: number;
  message: string | string[];
  errors?: string[];
  timestamp?: string;
  path?: string;
}
