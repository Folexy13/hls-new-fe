import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Building2, ChevronRight, History, Lock, Pill, RefreshCw, ShieldCheck } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { VoucherPlatformIcon, VoucherTaskSheet } from '@/components/benfek/VoucherTaskSheet';
import {
  PharmacyDirectoryItem,
  RedeemableMedication,
  VoucherEligibility,
  VoucherHistoryItem,
  VoucherPushStatus,
  VoucherRedemptionItem,
  VoucherSummary,
  VoucherTask,
  voucherMoney,
  voucherService,
} from '@/services/voucherService';
import type { PaginationMeta } from '@/services/growthService';
import { getApiErrorMessage } from '@/utils/apiError';

type SectionTab = 'tasks' | 'spend' | 'history';

const defaultPagination: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 20,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

const randomKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

const entryLabel = (type: string) => {
  switch (type) {
    case 'registration_reward': return 'Welcome voucher';
    case 'task_reward': return 'Task reward';
    case 'task_submitted': return 'Task pending review';
    case 'manual_credit': return 'Admin voucher credit';
    case 'redemption': return 'Medication redemption';
    case 'reversal': return 'Credit reversal';
    case 'refund': return 'Redemption refund';
    default: return type.replace(/_/g, ' ');
  }
};

const VoucherPage: React.FC = () => {
  const userId = String(useStore((state) => state.user?.id) || '');
  const [activeTab, setActiveTab] = useState<SectionTab>('tasks');
  const [summary, setSummary] = useState<VoucherSummary | null>(null);
  const [eligibility, setEligibility] = useState<VoucherEligibility | null>(null);
  const [tasks, setTasks] = useState<VoucherTask[]>([]);
  const [taskMeta, setTaskMeta] = useState<PaginationMeta>(defaultPagination);
  const [taskPage, setTaskPage] = useState(1);
  const [taskPlatform, setTaskPlatform] = useState('');
  const [selected, setSelected] = useState<VoucherTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // History state
  const [historyItems, setHistoryItems] = useState<VoucherHistoryItem[]>([]);
  const [historyMeta, setHistoryMeta] = useState<PaginationMeta>(defaultPagination);
  const [historyPage, setHistoryPage] = useState(1);

  // Pharmacy & Spend state
  const [pharmacies, setPharmacies] = useState<PharmacyDirectoryItem[]>([]);
  const [pharmacyQuery, setPharmacyQuery] = useState('');
  const latestPharmacySearch = useRef(0);
  const [inviteForm, setInviteForm] = useState({ pharmacyName: '', pharmacyPhone: '', pharmacyEmail: '' });
  const [medications, setMedications] = useState<RedeemableMedication[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemptionItem[]>([]);
  const [selectedMedId, setSelectedMedId] = useState('');
  const [customMedName, setCustomMedName] = useState('');
  const [customTotalNaira, setCustomTotalNaira] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [voucherApplyNaira, setVoucherApplyNaira] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');

  // Push notifications state
  const [pushStatus, setPushStatus] = useState<VoucherPushStatus | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    try {
      const [nextSummary, nextTasks] = await Promise.all([
        voucherService.summary(),
        voucherService.tasksPage({ page: taskPage, limit: 20, platform: taskPlatform || undefined }),
      ]);
      setSummary(nextSummary);
      setTasks(nextTasks.items);
      setTaskMeta(nextTasks.pagination);
    } catch {
      setFailed(true);
      throw new Error('Voucher unavailable');
    } finally {
      setLoading(false);
    }

    // Load secondary voucher details without failing the core summary/tasks view.
    const [eligRes, pushRes] = await Promise.allSettled([
      voucherService.eligibility(),
      voucherService.pushConfig(),
    ]);
    if (eligRes.status === 'fulfilled' && eligRes.value && typeof eligRes.value.spendingStatus === 'string') {
      setEligibility(eligRes.value);
    }
    if (pushRes.status === 'fulfilled' && pushRes.value && typeof pushRes.value.inAppEnabled === 'boolean') {
      setPushStatus(pushRes.value);
    }
  }, [taskPage, taskPlatform, userId]);

  const loadSpendData = useCallback(async () => {
    if (!userId) return;
    const search = ++latestPharmacySearch.current;
    const [medRes, redRes, pharmRes] = await Promise.allSettled([
      voucherService.medications(),
      voucherService.redemptions({ page: 1, limit: 20 }),
      voucherService.pharmacies(pharmacyQuery.trim() || undefined),
    ]);
    if (medRes.status === 'fulfilled' && Array.isArray(medRes.value?.items)) {
      setMedications(medRes.value.items);
    }
    if (redRes.status === 'fulfilled' && Array.isArray(redRes.value?.items)) {
      setRedemptions(redRes.value.items);
    }
    // A slow reply to an earlier search must not replace the result of a newer one
    if (search === latestPharmacySearch.current && pharmRes.status === 'fulfilled' && Array.isArray(pharmRes.value)) {
      setPharmacies(pharmRes.value);
    }
  }, [pharmacyQuery, userId]);

  const loadHistory = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await voucherService.history({ page: historyPage, limit: 20 });
      setHistoryItems(res.items);
      setHistoryMeta(res.pagination);
    } catch {
      setHistoryItems([]);
    }
  }, [historyPage, userId]);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  useEffect(() => {
    if (activeTab === 'spend') void loadSpendData();
    else if (activeTab === 'history') void loadHistory();
  }, [activeTab, loadHistory, loadSpendData]);

  const handleTogglePush = async () => {
    setPushBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      if (pushStatus?.subscribed) {
        await voucherService.removePushSubscription();
        setPushStatus((prev) => (prev ? { ...prev, subscribed: false } : prev));
        setActionNotice('Browser voucher notifications disabled.');
        return;
      }

      if (typeof window !== 'undefined' && 'Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setActionError('Allow notifications in your browser settings to receive voucher alerts.');
          return;
        }
      }

      let endpoint = `browser://hls-benfek-${userId}`;
      let p256dh: string | undefined;
      let auth: string | undefined;
      let channel: 'web_push' | 'browser' = 'browser';

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const registration = await navigator.serviceWorker.register('/voucher-sw.js');
          if (pushStatus?.vapidPublicKey && 'pushManager' in registration) {
            const sub = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: pushStatus.vapidPublicKey,
            });
            const json = sub.toJSON();
            if (json.endpoint) {
              endpoint = json.endpoint;
              p256dh = json.keys?.p256dh;
              auth = json.keys?.auth;
              channel = 'web_push';
            }
          }
        } catch {
          // Fall back to standard browser notification opt-in when push manager is unavailable.
        }
      }

      await voucherService.savePushSubscription({ endpoint, p256dh, auth, channel });
      setPushStatus((prev) => (prev ? { ...prev, subscribed: true } : prev));
      setActionNotice('Browser voucher notifications enabled.');
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not update browser notifications.'));
    } finally {
      setPushBusy(false);
    }
  };

  const handleLinkPharmacy = async (pharmacy: PharmacyDirectoryItem) => {
    setActionBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      const created = await voucherService.createPharmacyInvitation({
        pharmacyName: pharmacy.name,
        pharmacyPhone: pharmacy.phone || undefined,
        pharmacyEmail: pharmacy.email,
        pharmacyUserId: pharmacy.id,
      });
      setActionNotice(`Invitation ${created.code} sent to ${pharmacy.name}. Once accepted, medication redemption unlocks.`);
      await refresh();
      await loadSpendData();
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not invite pharmacy.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateCustomInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    setActionBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      const created = await voucherService.createPharmacyInvitation({
        pharmacyName: inviteForm.pharmacyName.trim(),
        pharmacyPhone: inviteForm.pharmacyPhone.trim() || undefined,
        pharmacyEmail: inviteForm.pharmacyEmail.trim() || undefined,
      });
      setInviteForm({ pharmacyName: '', pharmacyPhone: '', pharmacyEmail: '' });
      setActionNotice(`Pharmacy invite code ${created.code} created. Share this code with ${created.pharmacyName} to link.`);
      await refresh();
      await loadSpendData();
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not create pharmacy invitation.'));
    } finally {
      setActionBusy(false);
    }
  };

  const selectedMed = medications.find((m) => String(m.id) === selectedMedId) || null;
  const qtyNum = Math.max(1, Number.parseInt(quantity, 10) || 1);
  const computedTotalKobo = selectedMed
    ? selectedMed.priceKobo * qtyNum
    : Math.max(0, Math.round((Number(customTotalNaira) || 0) * 100));
  const maxVoucherKobo = Math.min(summary?.approvedKobo || 0, computedTotalKobo);
  const appliedKobo = Math.min(maxVoucherKobo, Math.max(0, Math.round((Number(voucherApplyNaira) || 0) * 100)));
  const remainingKobo = Math.max(0, computedTotalKobo - appliedKobo);

  const handleRedeem = async (event: React.FormEvent) => {
    event.preventDefault();
    setActionBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      const redemption = await voucherService.redeem(
        selectedMed
          ? {
              supplementId: selectedMed.id,
              quantity: qtyNum,
              voucherAmountKobo: appliedKobo,
            }
          : {
              medicationName: customMedName.trim(),
              itemCategory: 'Medication',
              quantity: qtyNum,
              totalAmountKobo: computedTotalKobo,
              voucherAmountKobo: appliedKobo,
            },
        randomKey(),
      );
      setActionNotice(
        redemption.remainingPaymentKobo > 0
          ? `Redemption ${redemption.code} created. Pay remaining ${voucherMoney(redemption.remainingPaymentKobo)} at your pharmacy to complete.`
          : `Redemption ${redemption.code} completed for ${redemption.medicationName}.`,
      );
      setSelectedMedId('');
      setCustomMedName('');
      setCustomTotalNaira('');
      setQuantity('1');
      setVoucherApplyNaira('');
      await refresh();
      await loadSpendData();
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not redeem voucher.'));
    } finally {
      setActionBusy(false);
    }
  };

  const isEligible = summary?.spendingStatus === 'eligible' || Boolean(eligibility?.eligible);

  return (
    <div className="min-h-screen bg-white px-4 pt-6 pb-24">
      <div className="mx-auto w-full max-w-xl">
        <div className="flex items-center justify-between gap-3 mb-6">
          <h1 className="text-2xl font-bold text-gray-950">Voucher</h1>
          {pushStatus && (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleTogglePush()}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {pushStatus.subscribed ? <Bell size={14} className="text-green-700" /> : <BellOff size={14} />}
              {pushStatus.subscribed ? 'Alerts on' : 'Enable alerts'}
            </button>
          )}
        </div>

        {loading && (
          <div role="status" className="h-36 animate-pulse rounded-lg bg-gray-100">
            <span className="sr-only">Loading voucher</span>
          </div>
        )}
        {failed && (
          <div role="alert" className="py-5 text-sm text-red-800">
            Couldn't load your voucher.
            <button className="ml-3 inline-flex items-center gap-2 underline" onClick={() => void refresh().catch(() => undefined)}>
              <RefreshCw size={16} />Try again
            </button>
          </div>
        )}

        {summary && (
          <section aria-label="Voucher balance" className="rounded-lg bg-green-800 p-6 text-white">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm">Approved balance</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs">
                {isEligible ? <ShieldCheck size={13} /> : <Lock size={13} />}
                {isEligible ? 'Ready to spend' : 'Spending locked'}
              </span>
            </div>
            <p className="text-4xl font-bold mt-2 mb-5">{voucherMoney(summary.approvedKobo)}</p>
            <div className="flex flex-wrap justify-between gap-3 text-sm">
              <span>{voucherMoney(summary.pendingKobo)} pending</span>
              <span>For medication only</span>
            </div>
          </section>
        )}

        {actionNotice && <p role="status" className="mt-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">{actionNotice}</p>}
        {actionError && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{actionError}</p>}

        {!loading && !failed && (
          <>
            <div className="mt-6 flex gap-2 border-b pb-3" role="tablist" aria-label="Voucher sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'tasks'}
                onClick={() => setActiveTab('tasks')}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${activeTab === 'tasks' ? 'bg-green-800 text-white' : 'bg-gray-100 text-gray-700'}`}
              >
                Tasks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'spend'}
                onClick={() => setActiveTab('spend')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${activeTab === 'spend' ? 'bg-green-800 text-white' : 'bg-gray-100 text-gray-700'}`}
              >
                <Pill size={14} /> Spend & Pharmacy
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'history'}
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${activeTab === 'history' ? 'bg-green-800 text-white' : 'bg-gray-100 text-gray-700'}`}
              >
                <History size={14} /> History
              </button>
            </div>

            {activeTab === 'tasks' && (
              <section aria-label="Voucher tasks" className="mt-6">
                <div className="flex items-center justify-between gap-2 pb-3 border-b">
                  <h2 className="font-semibold text-green-800">Tasks</h2>
                  <select
                    aria-label="Filter tasks by platform"
                    value={taskPlatform}
                    onChange={(e) => { setTaskPlatform(e.target.value); setTaskPage(1); }}
                    className="rounded border border-gray-200 px-2 py-1 text-xs text-gray-700"
                  >
                    <option value="">All platforms</option>
                    <option value="Instagram">Instagram</option>
                    <option value="Facebook">Facebook</option>
                    <option value="TikTok">TikTok</option>
                    <option value="YouTube">YouTube</option>
                  </select>
                </div>
                {tasks.length === 0 && <p className="py-10 text-center text-gray-600">No tasks right now</p>}
                {tasks.map((task) => (
                  <button
                    key={task.id}
                    className="flex w-full items-center gap-3 border-b py-5 text-left"
                    onClick={() => setSelected(task)}
                  >
                    <span className="voucher-platform"><VoucherPlatformIcon platform={task.platform} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words">{task.title}</span>
                      <span className="text-sm text-gray-600">{voucherMoney(task.rewardKobo)}</span>
                    </span>
                    <span className="text-sm text-green-800">
                      {task.status === 'pending_review'
                        ? 'Pending'
                        : task.status === 'approved'
                          ? 'Approved'
                          : task.status === 'rejected'
                            ? 'Rejected'
                            : task.status === 'expired'
                              ? 'Expired'
                              : task.placesLeft <= 0
                                ? 'Full'
                                : 'Start'}
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
                {taskMeta.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between text-xs text-gray-600">
                    <span>Page {taskMeta.page} of {taskMeta.totalPages}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!taskMeta.hasPrevPage}
                        onClick={() => setTaskPage((p) => Math.max(1, p - 1))}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={!taskMeta.hasNextPage}
                        onClick={() => setTaskPage((p) => p + 1)}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {activeTab === 'spend' && (
              <section aria-label="Medication voucher redemption" className="mt-6 space-y-6">
                <div className="rounded-lg border p-4">
                  <div className="flex items-center gap-2 font-semibold text-gray-900">
                    <Building2 size={18} className="text-green-700" />
                    <span>Qualifying Pharmacy</span>
                  </div>
                  {eligibility?.linkedPharmacy ? (
                    <div className="mt-2 text-sm text-gray-700">
                      <p className="font-medium text-green-900">{eligibility.linkedPharmacy.name}</p>
                      <p className="text-xs text-gray-500">
                        {eligibility.linkedPharmacy.phone || eligibility.linkedPharmacy.email}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-gray-600">
                      {eligibility?.lockReason || 'Link or invite a qualifying pharmacy to unlock medication voucher spending.'}
                    </p>
                  )}

                  {!eligibility?.linkedPharmacy && (
                    <div className="mt-4 space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Find registered pharmacy</label>
                        <div className="flex gap-2">
                          <input
                            value={pharmacyQuery}
                            onChange={(e) => setPharmacyQuery(e.target.value)}
                            placeholder="Search pharmacy name or phone..."
                            className="flex-1 rounded-md border px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => void loadSpendData()}
                            className="rounded-md border px-3 py-2 text-sm"
                          >
                            Search
                          </button>
                        </div>
                        {pharmacies.length > 0 && (
                          <div className="mt-2 max-h-48 overflow-y-auto divide-y rounded-md border">
                            {pharmacies.slice(0, 8).map((pharmacy) => (
                              <div key={pharmacy.id} className="flex items-center justify-between gap-2 p-2.5 text-sm">
                                <div className="min-w-0">
                                  <p className="font-medium truncate">{pharmacy.name}</p>
                                  <p className="text-xs text-gray-500 truncate">{pharmacy.phone || pharmacy.email}</p>
                                </div>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleLinkPharmacy(pharmacy)}
                                  className="shrink-0 rounded bg-green-800 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                                >
                                  Invite & link
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <form onSubmit={handleCreateCustomInvite} className="space-y-2.5 border-t pt-4">
                        <p className="text-xs font-medium text-gray-700">Or invite another pharmacy by name & phone</p>
                        <input
                          required
                          placeholder="Pharmacy name"
                          value={inviteForm.pharmacyName}
                          onChange={(e) => setInviteForm({ ...inviteForm, pharmacyName: e.target.value })}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            placeholder="Pharmacy phone"
                            value={inviteForm.pharmacyPhone}
                            onChange={(e) => setInviteForm({ ...inviteForm, pharmacyPhone: e.target.value })}
                            className="w-full rounded-md border px-3 py-2 text-sm"
                          />
                          <input
                            type="email"
                            placeholder="Pharmacy email (optional)"
                            value={inviteForm.pharmacyEmail}
                            onChange={(e) => setInviteForm({ ...inviteForm, pharmacyEmail: e.target.value })}
                            className="w-full rounded-md border px-3 py-2 text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={actionBusy || !inviteForm.pharmacyName.trim()}
                          className="rounded-md bg-green-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                        >
                          Generate pharmacy invite code
                        </button>
                      </form>
                    </div>
                  )}

                  {eligibility?.invitations && eligibility.invitations.length > 0 && (
                    <div className="mt-4 border-t pt-3 space-y-2">
                      <p className="text-xs font-medium text-gray-500">Your pharmacy invitations</p>
                      {eligibility.invitations.map((inv) => (
                        <div key={inv.id} className="flex items-center justify-between text-xs rounded bg-gray-50 px-3 py-2">
                          <div>
                            <span className="font-semibold">{inv.pharmacyName}</span> · Code: <span className="font-mono">{inv.code}</span>
                          </div>
                          <span className={inv.status === 'accepted' ? 'text-green-700 font-semibold' : 'text-amber-700'}>
                            {inv.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {isEligible && (
                  <form onSubmit={handleRedeem} className="rounded-lg border p-4 space-y-3">
                    <h2 className="font-semibold text-gray-900">Redeem voucher for medication</h2>
                    <p className="text-xs text-gray-600">Vouchers apply strictly to medications (supplements are excluded).</p>

                    {medications.length > 0 && (
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Select medication from linked pharmacy</label>
                        <select
                          value={selectedMedId}
                          onChange={(e) => {
                            setSelectedMedId(e.target.value);
                            const med = medications.find((m) => String(m.id) === e.target.value);
                            if (med && summary) {
                              const suggested = Math.min(summary.approvedKobo, med.priceKobo * qtyNum);
                              setVoucherApplyNaira(String(Math.floor(suggested / 100)));
                            }
                          }}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        >
                          <option value="">-- Enter counter medication manually --</option>
                          {medications.map((med) => (
                            <option key={med.id} value={med.id}>
                              {med.name} {med.strength ? `(${med.strength})` : ''} — {voucherMoney(med.priceKobo)} ({med.stock} in stock)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {!selectedMed && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          required
                          placeholder="Medication name"
                          value={customMedName}
                          onChange={(e) => setCustomMedName(e.target.value)}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                        <input
                          required
                          type="number"
                          min={1}
                          placeholder="Total medication price (NGN)"
                          value={customTotalNaira}
                          onChange={(e) => setCustomTotalNaira(e.target.value)}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Quantity</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">
                          Voucher to apply (max {voucherMoney(maxVoucherKobo)})
                        </label>
                        <input
                          required
                          type="number"
                          min={1}
                          max={Math.floor(maxVoucherKobo / 100)}
                          placeholder="Amount in NGN"
                          value={voucherApplyNaira}
                          onChange={(e) => setVoucherApplyNaira(e.target.value)}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    {computedTotalKobo > 0 && (
                      <div className="rounded bg-gray-50 p-3 text-xs text-gray-700 space-y-1">
                        <div className="flex justify-between"><span>Medication total:</span><strong>{voucherMoney(computedTotalKobo)}</strong></div>
                        <div className="flex justify-between"><span>Voucher applied:</span><strong className="text-green-700">-{voucherMoney(appliedKobo)}</strong></div>
                        <div className="flex justify-between border-t pt-1"><span>Remaining payment at pharmacy:</span><strong>{voucherMoney(remainingKobo)}</strong></div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={actionBusy || appliedKobo <= 0}
                      className="w-full rounded-md bg-green-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {actionBusy ? 'Redeeming...' : 'Redeem medication voucher'}
                    </button>
                  </form>
                )}

                {redemptions.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-gray-900">Your redemptions</h3>
                    {redemptions.map((item) => (
                      <div key={item.id} className="rounded-lg border p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{item.medicationName}</span>
                          <span className="font-mono text-xs bg-gray-100 px-2 py-0.5 rounded">{item.code}</span>
                        </div>
                        <p className="text-xs text-gray-600 mt-1">
                          Voucher: {voucherMoney(item.voucherAmountKobo)} · Remaining: {voucherMoney(item.remainingPaymentKobo)} ({item.remainingPaymentStatus})
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Status: {item.status} · {new Date(item.createdAt).toLocaleDateString('en-GB')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'history' && (
              <section aria-label="Voucher history" className="mt-6">
                <h2 className="font-semibold text-green-800 pb-3 border-b">Voucher history</h2>
                {historyItems.length === 0 && <p className="py-10 text-center text-gray-600">No voucher activity yet.</p>}
                {historyItems.map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 border-b py-4 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900">{entryLabel(entry.entryType)}</p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        {entry.note || entry.submission?.task.title || entry.redemption?.medicationName || entry.status}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {new Date(entry.createdAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`font-semibold ${entry.amountKobo >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                        {entry.amountKobo >= 0 ? '+' : ''}
                        {voucherMoney(entry.amountKobo)}
                      </p>
                      <span className="text-xs text-gray-500">{entry.status}</span>
                    </div>
                  </div>
                ))}
                {historyMeta.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between text-xs text-gray-600">
                    <span>Page {historyMeta.page} of {historyMeta.totalPages}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!historyMeta.hasPrevPage}
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={!historyMeta.hasNextPage}
                        onClick={() => setHistoryPage((p) => p + 1)}
                        className="rounded border px-3 py-1 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {userId && (
          <VoucherTaskSheet
            key={userId}
            userId={userId}
            selectedTask={selected}
            onDismiss={() => setSelected(null)}
            onSubmitted={refresh}
          />
        )}
      </div>
    </div>
  );
};

export default VoucherPage;
