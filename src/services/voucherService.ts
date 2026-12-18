import { apiClient } from '@/config/axios';

export interface VoucherTask {
  id: number;
  platform: string;
  title: string;
  rewardKobo: number;
  endsAt: string;
  placesLeft: number;
  isOpen: boolean;
  status: 'available' | 'opened' | 'pending_review' | 'approved' | 'rejected' | 'expired';
  rejectReason?: string;
  handle?: string;
}

export interface VoucherSummary {
  approvedKobo: number;
  pendingKobo: number;
}

export const voucherService = {
  async summary(): Promise<VoucherSummary> {
    return (await apiClient.get('/api/v2/voucher/summary')).data.data;
  },
  async tasks(): Promise<VoucherTask[]> {
    return (await apiClient.get('/api/v2/voucher/tasks')).data.data.items;
  },
  async task(id: number): Promise<VoucherTask> {
    return (await apiClient.get(`/api/v2/voucher/tasks/${id}`)).data.data;
  },
  async open(id: number): Promise<{ destinationUrl: string }> {
    return (await apiClient.post(`/api/v2/voucher/tasks/${id}/open`)).data.data;
  },
  async submit(id: number, handle: string, key: string) {
    await apiClient.post(`/api/v2/voucher/tasks/${id}/submit`, { handle, confirmed: true }, {
      headers: { 'Idempotency-Key': key },
    });
  },
};

export const voucherMoney = (kobo: number) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', maximumFractionDigits: 0,
}).format(kobo / 100);
