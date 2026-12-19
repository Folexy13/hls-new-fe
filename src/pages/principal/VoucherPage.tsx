import React, { useCallback, useEffect, useState } from 'react';
import BackToDashboardButton from '@/components/BackToDashboardButton';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckCircle2, Link2, RefreshCcw, Ticket } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  PrincipalInvitationItem,
  VoucherRedemptionItem,
  voucherMoney,
  voucherService,
} from '@/services/voucherService';
import { getApiErrorMessage } from '@/utils/apiError';

const VoucherPage: React.FC = () => {
  const [invitations, setInvitations] = useState<PrincipalInvitationItem[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<Record<number, 'cash' | 'bank_transfer' | 'pos' | 'paystack'>>({});
  const [paymentRefs, setPaymentRefs] = useState<Record<number, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, redRes] = await Promise.all([
        voucherService.principalInvitations({ page: 1, limit: 50 }),
        voucherService.principalRedemptions({ page: 1, limit: 50 }),
      ]);
      setInvitations(invRes.items);
      setRedemptions(redRes.items);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load pharmacy voucher data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLinkByCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!inviteCode.trim()) return;
    setBusyKey('link-code');
    try {
      await voucherService.linkPrincipalInvitationCode(inviteCode.trim());
      toast.success('Benfek pharmacy invitation linked to your account.');
      setInviteCode('');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not link invitation code.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcceptInvitation = async (id: number) => {
    setBusyKey(`inv-${id}`);
    try {
      await voucherService.acceptPrincipalInvitation(id);
      toast.success('Pharmacy invitation accepted and linked.');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not accept invitation.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmPayment = async (redemptionId: number) => {
    setBusyKey(`pay-${redemptionId}`);
    try {
      const method = paymentMethods[redemptionId] || 'cash';
      await voucherService.confirmPrincipalRedemptionPayment(redemptionId, method, paymentRefs[redemptionId]);
      toast.success('Remaining payment confirmed. Redemption is now ready for HLS settlement.');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not confirm remaining payment.'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-16 pt-[70px]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-6">
        <BackToDashboardButton className="text-black/90 hover:text-black/80" />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pharmacy Vouchers</h1>
            <p className="text-sm text-gray-600 mt-1">
              Accept Benfek pharmacy links, confirm remaining medication balances, and track HLS voucher settlements.
            </p>
          </div>
          <Button variant="outline" onClick={() => void loadData()} disabled={loading}>
            <RefreshCcw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>

        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-gray-900">
            <Link2 className="h-5 w-5 text-emerald-700" />
            <h2>Link an existing Benfek invitation code</h2>
          </div>
          <form onSubmit={handleLinkByCode} className="flex flex-col sm:flex-row gap-3">
            <Input
              placeholder="Enter invitation code (e.g. PHM-A1B2C3D4)"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className="sm:max-w-sm font-mono uppercase"
            />
            <Button type="submit" disabled={busyKey !== null || !inviteCode.trim()} className="bg-emerald-700 hover:bg-emerald-800 text-white">
              {busyKey === 'link-code' ? 'Linking...' : 'Link Invitation'}
            </Button>
          </form>

          {invitations.length > 0 && (
            <div className="pt-2 divide-y border-t">
              {invitations.map((inv) => (
                <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-gray-900">
                      {inv.benfek.firstName} {inv.benfek.lastName} · <span className="font-mono text-xs">{inv.code}</span>
                    </p>
                    <p className="text-xs text-gray-500">
                      {inv.benfek.email} {inv.benfek.phone ? `· ${inv.benfek.phone}` : ''}
                    </p>
                  </div>
                  {inv.status === 'accepted' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> Linked
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={busyKey !== null}
                      onClick={() => void handleAcceptInvitation(inv.id)}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      Accept & Link
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-gray-900">
            <Ticket className="h-5 w-5 text-emerald-700" />
            <h2>Medication Voucher Redemptions</h2>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Loading redemptions...</p>
          ) : redemptions.length === 0 ? (
            <p className="text-sm text-gray-500 py-6 text-center">
              No medication voucher redemptions for your pharmacy yet.
            </p>
          ) : (
            <div className="divide-y">
              {redemptions.map((item) => (
                <div key={item.id} className="py-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-900">
                        {item.medicationName} (×{item.quantity}) · <span className="font-mono text-xs">{item.code}</span>
                      </p>
                      <p className="text-xs text-gray-600">
                        Benfek: {item.benfek ? `${item.benfek.firstName} ${item.benfek.lastName} (${item.benfek.email})` : 'Benfek'}
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        Total: <strong>{voucherMoney(item.totalAmountKobo)}</strong> · Voucher:{' '}
                        <strong className="text-emerald-700">{voucherMoney(item.voucherAmountKobo)}</strong> · Remaining:{' '}
                        <strong>{voucherMoney(item.remainingPaymentKobo)}</strong> ({item.remainingPaymentStatus})
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-800">
                        Status: {item.status}
                      </span>
                      <span className={`rounded-full px-2.5 py-1 font-medium ${item.settlementStatus === 'settled' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        Settlement: {item.settlementStatus}
                      </span>
                    </div>
                  </div>

                  {item.status === 'pending_payment' && item.remainingPaymentKobo > 0 && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <select
                        aria-label="Remaining payment method"
                        value={paymentMethods[item.id] || 'cash'}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            [item.id]: e.target.value as 'cash' | 'bank_transfer' | 'pos' | 'paystack',
                          })
                        }
                        className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="cash">Cash</option>
                        <option value="pos">POS</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="paystack">Paystack</option>
                      </select>
                      <Input
                        placeholder="Receipt / transfer ref (optional)"
                        value={paymentRefs[item.id] || ''}
                        onChange={(e) => setPaymentRefs({ ...paymentRefs, [item.id]: e.target.value })}
                        className="sm:max-w-xs"
                      />
                      <Button
                        disabled={busyKey !== null}
                        onClick={() => void handleConfirmPayment(item.id)}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        {busyKey === `pay-${item.id}` ? 'Confirming...' : `Confirm ${voucherMoney(item.remainingPaymentKobo)} Paid`}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default VoucherPage;
