import type { TyreMasterDto } from './tyreMatcher';

export interface UserDto {
  username: string;
  role: 'admin' | 'viewer';
  displayName: string;
}

export interface WorkOrderItemDto {
  tyreMasterId: string;
  pid: string;
  tyreName: string;
  comType: string;
  greenTyreWeight: number;
  qty: number;
  rawSize: string;
  rawRim: string;
  rawEdc: string;
  rawPlatform: string;
  rawType: string;
  rawBrand: string;
  rawSidewall: string;
  rawWtInKgs: number;
  rawRemarks: string;
  matchType: 'exact' | 'fuzzy' | 'alias' | 'manual' | 'new_tyre';
}

export interface WorkOrderDto {
  _id: string;
  woNo: string;
  customerName: string;
  revNo: string;
  preparedDate: string;
  month: string;
  items: WorkOrderItemDto[];
  totalQty: number;
  totalWeight: number;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanningDataResponse {
  tyres: TyreMasterDto[];
  workOrders: WorkOrderDto[];
  settings: { activeMonth: string };
}

const TOKEN_KEY = 'sltl_planning_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getPlanningData: () => request<PlanningDataResponse>('/api/planning-data'),

  login: (username: string, password: string) =>
    request<{ token: string; user: UserDto }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<{ user: UserDto }>('/api/auth/me'),

  getAliases: () =>
    request<{ aliases: { signature: string; tyreMasterId: string; tyreName: string }[] }>(
      '/api/aliases'
    ),

  createTyre: (payload: {
    pid: string;
    pid2?: string;
    category: string;
    greenTyreWeight: number;
    curingTime: string;
    comType: string;
    tyreName: string;
  }) =>
    request<{ tyre: TyreMasterDto }>('/api/tyres', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTyre: (
    id: string,
    payload: Partial<{
      pid: string;
      pid2: string;
      category: string;
      greenTyreWeight: number;
      curingTime: string;
      comType: string;
      tyreName: string;
    }>
  ) =>
    request<{ tyre: TyreMasterDto }>(`/api/tyres/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTyre: (id: string) =>
    request<{ ok: boolean }>(`/api/tyres/${id}`, { method: 'DELETE' }),

  saveWorkOrder: (payload: {
    woNo: string;
    customerName: string;
    revNo: string;
    preparedDate: string;
    month: string;
    items: {
      tyreMasterId: string;
      qty: number;
      rawSize: string;
      rawRim: string;
      rawEdc: string;
      rawPlatform: string;
      rawType: string;
      rawBrand: string;
      rawSidewall: string;
      rawWtInKgs: number;
      rawRemarks: string;
      matchType: string;
    }[];
    learnAliases: { signature: string; tyreMasterId: string; tyreName: string }[];
  }) =>
    request<{ workOrder: WorkOrderDto; replaced: boolean; previousRevNo: string | null }>(
      '/api/work-orders',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateWorkOrder: (
    id: string,
    payload: Partial<{ month: string; revNo: string; customerName: string }>
  ) =>
    request<{ workOrder: WorkOrderDto }>(`/api/work-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteWorkOrder: (id: string) =>
    request<{ ok: boolean }>(`/api/work-orders/${id}`, { method: 'DELETE' }),

  updateSettings: (activeMonth: string) =>
    request<{ settings: { activeMonth: string } }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ activeMonth }),
    }),
};
