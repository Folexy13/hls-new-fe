import { apiClient } from '@/config/axios';

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface GrowthData {
  generatedAt: string;
  range: { start: string; end: string; previousStart: string; timezone: string; days: number };
  totals: {
    benfeks: { total: number; added: number; previous: number };
    principals: { total: number; added: number; previous: number };
    roles: Array<{ role: string; total: number; added: number; previous: number }>;
    activeProducts: number;
    uploadedProducts: number;
    productStatuses: Array<{ status: string; count: number }>;
  };
  activity: {
    paidOrders: number;
    previousPaidOrders: number;
    grossSalesKobo: number;
    previousGrossSalesKobo: number;
    vouchersClaimed: number;
    previousVouchersClaimed: number;
  };
  growth: Array<{ day: string; newBenfeks: number; newPrincipals: number; benfeks: number; principals: number }>;
  social: Array<{ platform: string; followers: number | null; change: number | null; observedOn: string | null; source: string }>;
  activation: { registered: number; assessed: number; connected: number; purchased: number };
  voucher: {
    approvedKobo: number;
    netMovementKobo: number;
    redeemedKobo: number | null;
    pending: number;
    approvedFollows: number;
    redemptionAvailable: boolean;
  };
  definitions: string[];
}

export interface VoucherReview {
  id: number;
  handle: string;
  status?: string;
  confirmedAt?: string;
  task: { title: string; platform: string };
  user: { firstName: string; lastName: string; email?: string };
}

export interface AdminVoucherTask {
  id: number;
  platform: 'Instagram' | 'Facebook' | 'TikTok' | 'YouTube';
  title: string;
  destinationUrl: string;
  rewardKobo: number;
  endsAt: string;
  participantLimit: number;
  isOpen: boolean;
  reserved: number;
  placesLeft: number;
}

export interface VoucherRegistrationClaim {
  id: number;
  userId: number;
  status: string;
  rewardKobo: number;
  rejectReason?: string | null;
  createdAt: string;
  user: { id: number; firstName: string; lastName: string; email: string };
}

export interface AdminVoucherLedgerItem {
  id: number;
  userId: number;
  user: { id: number; firstName: string; lastName: string; email: string };
  entryType: string;
  status: string;
  amountKobo: number;
  note: string | null;
  createdAt: string;
  isReversed: boolean;
  canReverse: boolean;
}

export interface AdminVoucherRedemption {
  id: number;
  code: string;
  medicationName: string;
  itemCategory: string;
  quantity: number;
  totalAmountKobo: number;
  voucherAmountKobo: number;
  remainingPaymentKobo: number;
  remainingPaymentStatus: string;
  remainingPaymentMethod: string | null;
  remainingPaymentRef: string | null;
  status: string;
  settlementStatus: string;
  settledAt: string | null;
  settlementRef: string | null;
  createdAt: string;
  benfek: { id: number; firstName: string; lastName: string; email: string };
  pharmacy: { id: number; name: string; email: string };
}

export interface VoucherSettings {
  registrationRewardEnabled: boolean;
  registrationRewardKobo: number;
  registrationRequiresApproval: boolean;
  manualLoadingEnabled: boolean;
  pendingCountsTowardCapacity: boolean;
}

const defaultMeta = (count: number): PaginationMeta => ({
  total: count,
  page: 1,
  limit: Math.max(count, 20),
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
});

export const growthService = {
  async overview(start: string, end: string, signal?: AbortSignal): Promise<GrowthData> {
    return (await apiClient.get('/api/v2/admin/growth', { params: { start, end }, signal })).data.data;
  },
  async export(start: string, end: string): Promise<Blob> {
    return (await apiClient.get('/api/v2/admin/growth/export', { params: { start, end }, responseType: 'blob' })).data;
  },
  async snapshot(platform: string, observedOn: string, followers: number) {
    await apiClient.post('/api/v2/admin/growth/social-snapshots', { platform, observedOn, followers });
  },
  async reviews(
    params?: { page?: number; limit?: number; status?: string; platform?: string; q?: string },
    signal?: AbortSignal,
  ): Promise<{ items: VoucherReview[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/admin/voucher/submissions', { params, signal })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async review(id: number, approve: boolean, reason?: string) {
    await apiClient.post(`/api/v2/admin/voucher/submissions/${id}/${approve ? 'approve' : 'reject'}`, approve ? {} : { reason });
  },
  async tasks(
    params?: { page?: number; limit?: number; platform?: string; isOpen?: string; q?: string },
    signal?: AbortSignal,
  ): Promise<{ items: AdminVoucherTask[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/admin/voucher/tasks', { params, signal })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async saveTask(
    payload: { platform: string; title: string; destinationUrl: string; endsAt: string; participantLimit: number; isOpen?: boolean },
    id?: number,
  ) {
    if (id) {
      return (await apiClient.patch(`/api/v2/admin/voucher/tasks/${id}`, payload)).data.data;
    }
    return (await apiClient.post('/api/v2/admin/voucher/tasks', payload)).data.data;
  },
  async registrationClaims(
    params?: { page?: number; limit?: number; status?: string; q?: string },
    signal?: AbortSignal,
  ): Promise<{ items: VoucherRegistrationClaim[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/admin/voucher/registration-claims', { params, signal })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async reviewRegistrationClaim(id: number, approve: boolean, reason?: string) {
    await apiClient.post(`/api/v2/admin/voucher/registration-claims/${id}/${approve ? 'approve' : 'reject'}`, approve ? {} : { reason });
  },
  async ledger(
    params?: { page?: number; limit?: number; entryType?: string; q?: string },
    signal?: AbortSignal,
  ): Promise<{ items: AdminVoucherLedgerItem[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/admin/voucher/ledger', { params, signal })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async reverseLedger(id: number, reason: string, key: string) {
    return (await apiClient.post(`/api/v2/admin/voucher/ledger/${id}/reverse`, { reason }, { headers: { 'Idempotency-Key': key } })).data.data;
  },
  async manualCredit(payload: { email: string; amountKobo: number; reason: string }, key: string) {
    return (await apiClient.post('/api/v2/admin/voucher/manual-credit', payload, { headers: { 'Idempotency-Key': key } })).data.data;
  },
  async redemptions(
    params?: { page?: number; limit?: number; status?: string; settlementStatus?: string; q?: string },
    signal?: AbortSignal,
  ): Promise<{ items: AdminVoucherRedemption[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/admin/voucher/redemptions', { params, signal })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async settleRedemption(id: number, settlementRef?: string) {
    return (await apiClient.post(`/api/v2/admin/voucher/redemptions/${id}/settle`, { settlementRef })).data.data;
  },
  async refundRedemption(id: number, reason: string) {
    return (await apiClient.post(`/api/v2/admin/voucher/redemptions/${id}/refund`, { reason })).data.data;
  },
  async settings(signal?: AbortSignal): Promise<VoucherSettings> {
    return (await apiClient.get('/api/v2/admin/voucher/settings', { signal })).data.data;
  },
  async updateSettings(patch: Partial<VoucherSettings>): Promise<VoucherSettings> {
    return (await apiClient.patch('/api/v2/admin/voucher/settings', patch)).data.data;
  },
};
