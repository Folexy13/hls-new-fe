import { apiClient } from '@/config/axios';

export interface GrowthData {
  generatedAt: string;
  range: { start: string; end: string; previousStart: string; timezone: string; days: number };
  totals: {
    benfeks: { total: number; added: number; previous: number };
    principals: { total: number; added: number; previous: number };
    roles: Array<{ role: string; total: number; added: number; previous: number }>;
    activeProducts: number; uploadedProducts: number;
    productStatuses: Array<{ status: string; count: number }>;
  };
  activity: { paidOrders: number; previousPaidOrders: number; grossSalesKobo: number; previousGrossSalesKobo: number;
    vouchersClaimed: number; previousVouchersClaimed: number };
  growth: Array<{ day: string; newBenfeks: number; newPrincipals: number; benfeks: number; principals: number }>;
  social: Array<{ platform: string; followers: number | null; change: number | null; observedOn: string | null; source: string }>;
  activation: { registered: number; assessed: number; connected: number; purchased: number };
  voucher: { approvedKobo: number; netMovementKobo: number; redeemedKobo: number | null; pending: number; approvedFollows: number; redemptionAvailable: boolean };
  definitions: string[];
}
export interface VoucherReview {
  id: number; handle: string; confirmedAt: string;
  task: { title: string; platform: string };
  user: { firstName: string; lastName: string };
}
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
  async reviews(signal?: AbortSignal): Promise<VoucherReview[]> {
    return (await apiClient.get('/api/v2/admin/voucher/submissions', { signal })).data.data.items;
  },
  async review(id: number, approve: boolean, reason?: string) {
    await apiClient.post(`/api/v2/admin/voucher/submissions/${id}/${approve ? 'approve' : 'reject'}`, approve ? {} : { reason });
  },
};
