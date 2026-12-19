import { apiClient } from '@/config/axios';
import type { PaginationMeta } from './growthService';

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
  spendingStatus?: 'eligible' | 'locked';
}

export interface VoucherEligibility {
  approvedKobo: number;
  pendingKobo: number;
  spendingStatus: 'eligible' | 'locked';
  eligible: boolean;
  lockReason: string | null;
  medicationOnly: boolean;
  linkedPharmacy: { id: number; name: string; phone: string | null; email: string; linkedAt: string | null } | null;
  invitations: Array<{
    id: number;
    code: string;
    pharmacyName: string;
    pharmacyPhone: string | null;
    pharmacyEmail: string | null;
    pharmacyUserId: number | null;
    status: string;
    linkedAt: string | null;
    createdAt: string;
  }>;
  registrationClaim: { status: string; rewardKobo: number; rejectReason: string | null } | null;
}

export interface VoucherHistoryItem {
  id: number;
  entryType: string;
  status: string;
  amountKobo: number;
  note: string | null;
  createdAt: string;
  submission?: { id: number; status: string; handle: string | null; task: { title: string; platform: string } } | null;
  redemption?: { id: number; code: string; medicationName: string; status: string } | null;
}

export interface PharmacyDirectoryItem {
  id: number;
  name: string;
  ownerName: string;
  email: string;
  phone: string | null;
  location: string | null;
}

export interface RedeemableMedication {
  id: number;
  name: string;
  category: string;
  priceKobo: number;
  stock: number;
  strength: string | null;
  manufacturer: string | null;
}

export interface VoucherRedemptionItem {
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
  benfek?: { id: number; firstName: string; lastName: string; email: string; phone?: string | null };
  pharmacy?: { id: number; name: string; email: string };
}

export interface PrincipalInvitationItem {
  id: number;
  code: string;
  pharmacyName: string;
  pharmacyPhone: string | null;
  pharmacyEmail: string | null;
  status: string;
  linkedAt: string | null;
  createdAt: string;
  benfek: { id: number; firstName: string; lastName: string; email: string; phone?: string | null };
}

export interface PrincipalPurchaseItem {
  id: string;
  orderId: number | null;
  redemptionId: number | null;
  orderNumber: string;
  benfekName: string;
  benfekEmail: string | null;
  date: string;
  amountKobo: number;
  voucherAmountKobo: number;
  remainingPaymentKobo: number;
  paymentMethod: string;
  status: string;
  settlementStatus: string | null;
  items: number;
  productNames: string[];
  source: string;
}

export interface VoucherPushStatus {
  inAppEnabled: boolean;
  browserNotificationSupported: boolean;
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  oneSignalConfigured: boolean;
  subscribed: boolean;
}

const defaultMeta = (count: number): PaginationMeta => ({
  total: count,
  page: 1,
  limit: Math.max(count, 20),
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
});

export const voucherService = {
  async summary(): Promise<VoucherSummary> {
    return (await apiClient.get('/api/v2/voucher/summary')).data.data;
  },
  async eligibility(): Promise<VoucherEligibility> {
    return (await apiClient.get('/api/v2/voucher/eligibility')).data.data;
  },
  async tasks(): Promise<VoucherTask[]> {
    return (await apiClient.get('/api/v2/voucher/tasks')).data.data.items;
  },
  async tasksPage(params?: { page?: number; limit?: number; platform?: string; status?: string; q?: string }): Promise<{ items: VoucherTask[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/voucher/tasks', { params })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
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
  async history(params?: { page?: number; limit?: number; entryType?: string }): Promise<{ items: VoucherHistoryItem[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/voucher/history', { params })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async pharmacies(q?: string): Promise<PharmacyDirectoryItem[]> {
    return (await apiClient.get('/api/v2/voucher/pharmacies', { params: q ? { q } : undefined })).data.data?.items || [];
  },
  async createPharmacyInvitation(payload: { pharmacyName: string; pharmacyPhone?: string; pharmacyEmail?: string; pharmacyUserId?: number }) {
    return (await apiClient.post('/api/v2/voucher/pharmacy-invitations', payload)).data.data;
  },
  async medications(q?: string): Promise<{ linkedPharmacy: VoucherEligibility['linkedPharmacy']; items: RedeemableMedication[] }> {
    return (await apiClient.get('/api/v2/voucher/medications', { params: q ? { q } : undefined })).data.data;
  },
  async redemptions(params?: { page?: number; limit?: number }): Promise<{ items: VoucherRedemptionItem[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/voucher/redemptions', { params })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async redeem(
    payload: { supplementId?: number; medicationName?: string; itemCategory?: string; quantity?: number; totalAmountKobo?: number; voucherAmountKobo: number },
    key: string,
  ): Promise<VoucherRedemptionItem> {
    return (await apiClient.post('/api/v2/voucher/redeem', payload, { headers: { 'Idempotency-Key': key } })).data.data;
  },
  async pushConfig(): Promise<VoucherPushStatus> {
    return (await apiClient.get('/api/v2/voucher/push-config')).data.data;
  },
  async savePushSubscription(payload: { endpoint: string; p256dh?: string; auth?: string; channel?: 'web_push' | 'onesignal' | 'browser' }) {
    return (await apiClient.post('/api/v2/voucher/push-subscription', payload)).data.data;
  },
  async removePushSubscription(endpoint?: string) {
    return (await apiClient.delete('/api/v2/voucher/push-subscription', { data: endpoint ? { endpoint } : {} })).data.data;
  },
  async principalInvitations(params?: { page?: number; limit?: number; status?: string }): Promise<{ items: PrincipalInvitationItem[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/voucher/principal/invitations', { params })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async acceptPrincipalInvitation(id: number) {
    return (await apiClient.post(`/api/v2/voucher/principal/invitations/${id}/accept`)).data.data;
  },
  async linkPrincipalInvitationCode(code: string) {
    return (await apiClient.post('/api/v2/voucher/principal/invitations/link-code', { code })).data.data;
  },
  async principalRedemptions(params?: { page?: number; limit?: number; status?: string; settlementStatus?: string; q?: string }): Promise<{ items: VoucherRedemptionItem[]; pagination: PaginationMeta }> {
    const data = (await apiClient.get('/api/v2/voucher/principal/redemptions', { params })).data.data;
    const items = data?.items || [];
    return { items, pagination: data?.pagination || defaultMeta(items.length) };
  },
  async confirmPrincipalRedemptionPayment(id: number, paymentMethod: 'cash' | 'bank_transfer' | 'pos' | 'paystack', paymentRef?: string) {
    return (await apiClient.post(`/api/v2/voucher/principal/redemptions/${id}/confirm-payment`, { paymentMethod, paymentRef })).data.data;
  },
  async principalPurchases(params?: { page?: number; limit?: number; status?: string; q?: string }): Promise<{
    items: PrincipalPurchaseItem[];
    summary: { totalPurchases: number; totalRevenueKobo: number };
    pagination: PaginationMeta;
  }> {
    const data = (await apiClient.get('/api/v2/principals/me/purchases', { params })).data.data;
    const items = data?.items || [];
    return {
      items,
      summary: data?.summary || { totalPurchases: items.length, totalRevenueKobo: 0 },
      pagination: data?.pagination || defaultMeta(items.length),
    };
  },
  async recordPrincipalPurchase(payload: { supplementId: number; quantity: number; benfekEmail?: string; paymentMethod: 'cash' | 'bank_transfer' | 'pos'; notes?: string }) {
    return (await apiClient.post('/api/v2/principals/me/purchases', payload)).data.data;
  },
};

export const voucherMoney = (kobo: number) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', maximumFractionDigits: 0,
}).format(kobo / 100);
