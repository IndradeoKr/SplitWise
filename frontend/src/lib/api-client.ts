import { clearAccessToken, getAccessToken, setAccessToken } from '@/lib/auth';
import {
  AddGroupMemberPayload,
  ApiErrorPayload,
  AuthResponse,
  CreateExpensePayload,
  CreateGroupPayload,
  CreateSettlementPayload,
  ExpenseDetailDto,
  ExpenseResponseDto,
  GroupBalancesResponse,
  GroupDetailDto,
  GroupMemberDto,
  GroupSummaryDto,
  MyBalancesResponse,
  NotificationDto,
  NotificationsResponse,
  SettlementResponseDto,
  UpdateExpensePayload,
  UserDto,
} from '@/types/api';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errors: string[];
  public readonly path?: string;

  constructor(message: string, statusCode: number, errors: string[] = [], path?: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.path = path;
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthHeader?: boolean;
}

function extractErrorMessage(payload: Partial<ApiErrorPayload> | null, status: number): {
  message: string;
  errors: string[];
} {
  if (!payload) {
    return {
      message: status === 401 ? 'Authentication required.' : `Request failed (${status})`,
      errors: [],
    };
  }

  const errors: string[] = Array.isArray(payload.errors)
    ? payload.errors.map(String)
    : Array.isArray(payload.message)
      ? payload.message.map(String)
      : [];

  let message = '';
  if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
    message = payload.message;
  } else if (Array.isArray(payload.message) && payload.message.length > 0) {
    message = payload.message.join(', ');
  } else if (errors.length > 0) {
    message = errors[0];
  } else {
    message = `Request failed (${status})`;
  }

  return { message, errors };
}

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers: customHeaders, skipAuthHeader, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('Accept', 'application/json');

  if (!skipAuthHeader) {
    const token = getAccessToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE_URL.replace(/\/$/, '')}/${endpoint.replace(/^\//, '')}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the Splitwise API server. Ensure the backend is running on port 4000.',
      0,
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (!response.ok) {
    let errorPayload: Partial<ApiErrorPayload> | null = null;
    if (isJson) {
      try {
        errorPayload = (await response.json()) as Partial<ApiErrorPayload>;
      } catch {
        errorPayload = null;
      }
    }
    const { message, errors } = extractErrorMessage(errorPayload, response.status);
    throw new ApiError(message, response.status, errors, errorPayload?.path);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  if (isJson) {
    return (await response.json()) as T;
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const authApi = {
  async register(payload: { name: string; email: string; password: string }): Promise<AuthResponse> {
    const res = await apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: payload,
      skipAuthHeader: true,
    });
    if (res.accessToken) {
      setAccessToken(res.accessToken);
    }
    return res;
  },

  async login(payload: { email: string; password: string }): Promise<AuthResponse> {
    const res = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuthHeader: true,
    });
    if (res.accessToken) {
      setAccessToken(res.accessToken);
    }
    return res;
  },

  async logout(): Promise<{ message: string }> {
    try {
      return await apiRequest<{ message: string }>('/auth/logout', {
        method: 'POST',
      });
    } finally {
      clearAccessToken();
    }
  },

  async me(): Promise<UserDto> {
    return apiRequest<UserDto>('/auth/me', {
      method: 'GET',
    });
  },
};

export const usersApi = {
  async search(query: string): Promise<UserDto[]> {
    const encoded = encodeURIComponent(query.trim());
    return apiRequest<UserDto[]>(`/users/search?q=${encoded}`);
  },

  async getMyBalances(): Promise<MyBalancesResponse> {
    return apiRequest<MyBalancesResponse>('/users/me/balances');
  },

  async getMySettlements(): Promise<SettlementResponseDto[]> {
    return apiRequest<SettlementResponseDto[]>('/users/me/settlements');
  },
};

export const groupsApi = {
  async create(payload: CreateGroupPayload): Promise<GroupDetailDto> {
    return apiRequest<GroupDetailDto>('/groups', {
      method: 'POST',
      body: payload,
    });
  },

  async list(): Promise<GroupSummaryDto[]> {
    return apiRequest<GroupSummaryDto[]>('/groups');
  },

  async get(groupId: string): Promise<GroupDetailDto> {
    return apiRequest<GroupDetailDto>(`/groups/${groupId}`);
  },

  async addMember(groupId: string, payload: AddGroupMemberPayload): Promise<GroupMemberDto> {
    return apiRequest<GroupMemberDto>(`/groups/${groupId}/members`, {
      method: 'POST',
      body: payload,
    });
  },

  async listMembers(groupId: string): Promise<GroupMemberDto[]> {
    return apiRequest<GroupMemberDto[]>(`/groups/${groupId}/members`);
  },
};

export const expensesApi = {
  async create(groupId: string, payload: CreateExpensePayload): Promise<ExpenseResponseDto> {
    return apiRequest<ExpenseResponseDto>(`/groups/${groupId}/expenses`, {
      method: 'POST',
      body: payload,
    });
  },

  async list(groupId: string, includeDeleted = false): Promise<ExpenseResponseDto[]> {
    const qs = includeDeleted ? '?includeDeleted=true' : '?includeDeleted=false';
    return apiRequest<ExpenseResponseDto[]>(`/groups/${groupId}/expenses${qs}`);
  },

  async get(expenseId: string): Promise<ExpenseDetailDto> {
    return apiRequest<ExpenseDetailDto>(`/expenses/${expenseId}`);
  },

  async update(expenseId: string, payload: UpdateExpensePayload): Promise<ExpenseResponseDto> {
    return apiRequest<ExpenseResponseDto>(`/expenses/${expenseId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  async remove(expenseId: string): Promise<{ message: string; id: string }> {
    return apiRequest<{ message: string; id: string }>(`/expenses/${expenseId}`, {
      method: 'DELETE',
    });
  },
};

export const balancesApi = {
  async getGroupBalances(groupId: string): Promise<GroupBalancesResponse> {
    return apiRequest<GroupBalancesResponse>(`/groups/${groupId}/balances`);
  },
};

export const settlementsApi = {
  async create(groupId: string, payload: CreateSettlementPayload): Promise<SettlementResponseDto> {
    const headers: Record<string, string> = {};
    if (payload.idempotencyKey) {
      headers['Idempotency-Key'] = payload.idempotencyKey;
    }
    return apiRequest<SettlementResponseDto>(`/groups/${groupId}/settlements`, {
      method: 'POST',
      headers,
      body: payload,
    });
  },

  async listByGroup(groupId: string): Promise<SettlementResponseDto[]> {
    return apiRequest<SettlementResponseDto[]>(`/groups/${groupId}/settlements`);
  },
};

export const notificationsApi = {
  async list(): Promise<NotificationsResponse> {
    return apiRequest<NotificationsResponse>('/notifications');
  },

  async markRead(notificationId: string): Promise<NotificationDto> {
    return apiRequest<NotificationDto>(`/notifications/${notificationId}/read`, {
      method: 'PATCH',
    });
  },

  async markAllRead(): Promise<{ updated: number }> {
    return apiRequest<{ updated: number }>('/notifications/read-all', {
      method: 'POST',
    });
  },
};
