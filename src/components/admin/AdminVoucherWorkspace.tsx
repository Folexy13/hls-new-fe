import { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import {
  AdminVoucherLedgerItem,
  AdminVoucherRedemption,
  AdminVoucherTask,
  growthService,
  PaginationMeta,
  VoucherRegistrationClaim,
  VoucherReview,
  VoucherSettings,
} from '@/services/growthService';
import { voucherMoney } from '@/services/voucherService';
import { getApiErrorMessage } from '@/utils/apiError';

type Tab = 'reviews' | 'tasks' | 'redemptions' | 'ledger' | 'settings';
const PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'YouTube'] as const;

const emptyTaskForm = () => ({
  id: null as number | null,
  platform: 'Instagram' as (typeof PLATFORMS)[number],
  title: '',
  destinationUrl: '',
  endsAt: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 16),
  participantLimit: '100',
  isOpen: true,
});

const randomKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

function Pager({ meta, onPage }: { meta: PaginationMeta; onPage: (page: number) => void }) {
  if (meta.totalPages <= 1 && meta.total <= meta.limit) return null;
  return (
    <div className="growth-pager">
      <span className="growth-muted">
        Page {meta.page} of {meta.totalPages} · {meta.total} total
      </span>
      <div className="growth-review-actions">
        <button type="button" disabled={!meta.hasPrevPage} onClick={() => onPage(meta.page - 1)}>Previous</button>
        <button type="button" disabled={!meta.hasNextPage} onClick={() => onPage(meta.page + 1)}>Next</button>
      </div>
    </div>
  );
}

interface Props {
  onMutated: () => void;
}

export default function AdminVoucherWorkspace({ onMutated }: Props) {
  const [tab, setTab] = useState<Tab>('reviews');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Review queue state
  const [reviews, setReviews] = useState<VoucherReview[]>([]);
  const [reviewMeta, setReviewMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewStatus, setReviewStatus] = useState('pending_review');
  const [reviewPlatform, setReviewPlatform] = useState('');
  const [reviewQuery, setReviewQuery] = useState('');
  const [reviewPage, setReviewPage] = useState(1);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Registration claims state
  const [regClaims, setRegClaims] = useState<VoucherRegistrationClaim[]>([]);
  const [regReasons, setRegReasons] = useState<Record<number, string>>({});

  // Tasks state
  const [tasks, setTasks] = useState<AdminVoucherTask[]>([]);
  const [taskMeta, setTaskMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskPlatform, setTaskPlatform] = useState('');
  const [taskOpenFilter, setTaskOpenFilter] = useState('');
  const [taskQuery, setTaskQuery] = useState('');
  const [taskPage, setTaskPage] = useState(1);
  const [taskForm, setTaskForm] = useState(emptyTaskForm);
  const [taskSaving, setTaskSaving] = useState(false);

  // Redemptions state
  const [redemptions, setRedemptions] = useState<AdminVoucherRedemption[]>([]);
  const [redemptionMeta, setRedemptionMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [redemptionLoading, setRedemptionLoading] = useState(false);
  const [redemptionStatus, setRedemptionStatus] = useState('all');
  const [settlementFilter, setSettlementFilter] = useState('all');
  const [redemptionPage, setRedemptionPage] = useState(1);
  const [settlementRefs, setSettlementRefs] = useState<Record<number, string>>({});
  const [refundReasons, setRefundReasons] = useState<Record<number, string>>({});

  // Ledger & manual credit state
  const [ledger, setLedger] = useState<AdminVoucherLedgerItem[]>([]);
  const [ledgerMeta, setLedgerMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerType, setLedgerType] = useState('all');
  const [ledgerQuery, setLedgerQuery] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [reverseReasons, setReverseReasons] = useState<Record<number, string>>({});
  const [creditForm, setCreditForm] = useState({ email: '', amountNaira: '1000', reason: '' });

  // Settings state
  const [settings, setSettings] = useState<VoucherSettings | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [rewardNairaInput, setRewardNairaInput] = useState('2000');

  const loadReviews = useCallback(async () => {
    setReviewLoading(true);
    setError('');
    try {
      const [subRes, claimRes] = await Promise.all([
        growthService.reviews({
          page: reviewPage,
          limit: 20,
          status: reviewStatus,
          platform: reviewPlatform || undefined,
          q: reviewQuery.trim() || undefined,
        }),
        growthService.registrationClaims({ status: 'pending_review', limit: 20 }).catch(() => ({
          items: [],
          pagination: { total: 0, page: 1, limit: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false },
        })),
      ]);
      setReviews(subRes.items);
      setReviewMeta(subRes.pagination);
      setRegClaims(claimRes.items);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load submissions awaiting review.'));
    } finally {
      setReviewLoading(false);
    }
  }, [reviewPage, reviewPlatform, reviewQuery, reviewStatus]);

  const loadTasks = useCallback(async () => {
    setTaskLoading(true);
    setError('');
    try {
      const res = await growthService.tasks({
        page: taskPage,
        limit: 20,
        platform: taskPlatform || undefined,
        isOpen: taskOpenFilter || undefined,
        q: taskQuery.trim() || undefined,
      });
      setTasks(res.items);
      setTaskMeta(res.pagination);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load voucher tasks.'));
    } finally {
      setTaskLoading(false);
    }
  }, [taskOpenFilter, taskPage, taskPlatform, taskQuery]);

  const loadRedemptions = useCallback(async () => {
    setRedemptionLoading(true);
    setError('');
    try {
      const res = await growthService.redemptions({
        page: redemptionPage,
        limit: 20,
        status: redemptionStatus,
        settlementStatus: settlementFilter,
      });
      setRedemptions(res.items);
      setRedemptionMeta(res.pagination);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load voucher redemptions.'));
    } finally {
      setRedemptionLoading(false);
    }
  }, [redemptionPage, redemptionStatus, settlementFilter]);

  const loadLedger = useCallback(async () => {
    setLedgerLoading(true);
    setError('');
    try {
      const [res, cfg] = await Promise.all([
        growthService.ledger({
          page: ledgerPage,
          limit: 20,
          entryType: ledgerType,
          q: ledgerQuery.trim() || undefined,
        }),
        settings ? Promise.resolve(settings) : growthService.settings().catch(() => null),
      ]);
      setLedger(res.items);
      setLedgerMeta(res.pagination);
      if (cfg && !settings) {
        setSettings(cfg);
        setRewardNairaInput(String(Math.round(cfg.registrationRewardKobo / 100)));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load voucher ledger.'));
    } finally {
      setLedgerLoading(false);
    }
  }, [ledgerPage, ledgerQuery, ledgerType, settings]);

  const loadSettings = useCallback(async () => {
    setError('');
    try {
      const cfg = await growthService.settings();
      setSettings(cfg);
      setRewardNairaInput(String(Math.round(cfg.registrationRewardKobo / 100)));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load voucher settings.'));
    }
  }, []);

  useEffect(() => {
    if (tab === 'reviews') void loadReviews();
    else if (tab === 'tasks') void loadTasks();
    else if (tab === 'redemptions') void loadRedemptions();
    else if (tab === 'ledger') void loadLedger();
    else if (tab === 'settings') void loadSettings();
  }, [tab, loadReviews, loadTasks, loadRedemptions, loadLedger, loadSettings]);

  const handleReview = async (id: number, approve: boolean) => {
    setBusyId(`sub-${id}`);
    setError('');
    setNotice('');
    try {
      await growthService.review(id, approve, reasons[id]);
      setNotice(approve ? 'Submission approved.' : 'Submission rejected.');
      await loadReviews();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update submission.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewRegistration = async (id: number, approve: boolean) => {
    setBusyId(`reg-${id}`);
    setError('');
    setNotice('');
    try {
      await growthService.reviewRegistrationClaim(id, approve, regReasons[id]);
      setNotice(approve ? 'Welcome voucher approved.' : 'Welcome voucher rejected.');
      await loadReviews();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update registration voucher claim.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveTask = async (event: React.FormEvent) => {
    event.preventDefault();
    setTaskSaving(true);
    setError('');
    setNotice('');
    try {
      const limit = Number.parseInt(taskForm.participantLimit, 10);
      if (!Number.isInteger(limit) || limit < 1) {
        setError('Participant limit must be at least 1.');
        return;
      }
      await growthService.saveTask(
        {
          platform: taskForm.platform,
          title: taskForm.title.trim(),
          destinationUrl: taskForm.destinationUrl.trim(),
          endsAt: new Date(taskForm.endsAt).toISOString(),
          participantLimit: limit,
          isOpen: taskForm.isOpen,
        },
        taskForm.id || undefined,
      );
      setNotice(taskForm.id ? 'Voucher task updated.' : 'Voucher task created.');
      setTaskForm(emptyTaskForm());
      await loadTasks();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not save voucher task.'));
    } finally {
      setTaskSaving(false);
    }
  };

  const handleSettle = async (id: number) => {
    setBusyId(`settle-${id}`);
    setError('');
    setNotice('');
    try {
      await growthService.settleRedemption(id, settlementRefs[id]);
      setNotice('Redemption settled to pharmacy wallet.');
      await loadRedemptions();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not settle redemption.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (id: number) => {
    setBusyId(`refund-${id}`);
    setError('');
    setNotice('');
    try {
      await growthService.refundRedemption(id, refundReasons[id] || '');
      setNotice('Redemption refunded to Benfek voucher balance.');
      await loadRedemptions();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not refund redemption.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReverse = async (id: number) => {
    setBusyId(`rev-${id}`);
    setError('');
    setNotice('');
    try {
      await growthService.reverseLedger(id, reverseReasons[id] || '', randomKey());
      setNotice('Voucher credit reversed.');
      await loadLedger();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reverse ledger entry.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleManualCredit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusyId('manual-credit');
    setError('');
    setNotice('');
    try {
      const amountNaira = Number(creditForm.amountNaira);
      if (!Number.isFinite(amountNaira) || amountNaira <= 0) {
        setError('Enter a valid amount in NGN.');
        return;
      }
      await growthService.manualCredit(
        {
          email: creditForm.email.trim(),
          amountKobo: Math.round(amountNaira * 100),
          reason: creditForm.reason.trim(),
        },
        randomKey(),
      );
      setNotice('Manual voucher credit added.');
      setCreditForm({ email: '', amountNaira: '1000', reason: '' });
      await loadLedger();
      onMutated();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load manual voucher credit.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setSettingsSaving(true);
    setError('');
    setNotice('');
    try {
      const naira = Number(rewardNairaInput);
      if (!Number.isFinite(naira) || naira < 0) {
        setError('Enter a valid registration reward amount.');
        return;
      }
      const saved = await growthService.updateSettings({
        ...settings,
        registrationRewardKobo: Math.round(naira * 100),
      });
      setSettings(saved);
      setNotice('Voucher settings saved.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update voucher settings.'));
    } finally {
      setSettingsSaving(false);
    }
  };

  return (
    <section className="growth-section">
      <div className="growth-subtabs" role="tablist" aria-label="Voucher operations">
        {([
          ['reviews', 'Review queue'],
          ['tasks', 'Tasks'],
          ['redemptions', 'Redemptions & settlement'],
          ['ledger', 'Ledger & reversals'],
          ['settings', 'Settings'],
        ] as Array<[Tab, string]>).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              setError('');
              setNotice('');
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && <p className="growth-notice" role="status">{notice}</p>}
      {error && <p className="growth-error" role="alert">{error}</p>}

      {tab === 'reviews' && (
        <div>
          <div className="growth-section-heading">
            <h2>Review queue · all pending submissions</h2>
            <button type="button" className="growth-text-button" onClick={() => void loadReviews()}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
          <div className="growth-filter-bar">
            <select aria-label="Submission status" value={reviewStatus} onChange={(e) => { setReviewStatus(e.target.value); setReviewPage(1); }}>
              <option value="pending_review">Pending review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All statuses</option>
            </select>
            <select aria-label="Filter platform" value={reviewPlatform} onChange={(e) => { setReviewPlatform(e.target.value); setReviewPage(1); }}>
              <option value="">All platforms</option>
              {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input
              aria-label="Search submissions"
              placeholder="Search handle, user, or task..."
              value={reviewQuery}
              onChange={(e) => { setReviewQuery(e.target.value); setReviewPage(1); }}
            />
          </div>

          {reviewLoading && <p role="status">Loading submissions...</p>}
          {!reviewLoading && !reviews.length && <p className="growth-muted">No submissions awaiting review</p>}
          {reviews.map((item) => (
            <article className="growth-review" key={item.id}>
              <div>
                <h3>{item.user.firstName} {item.user.lastName}</h3>
                <p>{item.task.title} · {item.task.platform} · {item.handle}</p>
              </div>
              <label>
                Rejection reason
                <input
                  maxLength={500}
                  value={reasons[item.id] || ''}
                  onChange={(event) => setReasons({ ...reasons, [item.id]: event.target.value })}
                />
              </label>
              <div className="growth-review-actions">
                {(!item.status || item.status === 'pending_review') ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId !== null || !reasons[item.id]?.trim()}
                      onClick={() => void handleReview(item.id, false)}
                    >
                      <X size={16} />Reject
                    </button>
                    <button
                      type="button"
                      className="growth-primary"
                      disabled={busyId !== null}
                      onClick={() => void handleReview(item.id, true)}
                    >
                      <Check size={16} />Approve
                    </button>
                  </>
                ) : (
                  <span className="growth-muted">{item.status}</span>
                )}
              </div>
            </article>
          ))}
          <Pager meta={reviewMeta} onPage={setReviewPage} />

          {regClaims.length > 0 && (
            <div className="growth-subsection">
              <h3>Unreferred welcome vouchers awaiting approval ({regClaims.length})</h3>
              {regClaims.map((claim) => (
                <article className="growth-review" key={claim.id}>
                  <div>
                    <h3>{claim.user.firstName} {claim.user.lastName}</h3>
                    <p>{claim.user.email} · {voucherMoney(claim.rewardKobo)} welcome bonus</p>
                  </div>
                  <label>
                    Rejection reason
                    <input
                      maxLength={500}
                      value={regReasons[claim.id] || ''}
                      onChange={(e) => setRegReasons({ ...regReasons, [claim.id]: e.target.value })}
                    />
                  </label>
                  <div className="growth-review-actions">
                    <button
                      type="button"
                      disabled={busyId !== null || !regReasons[claim.id]?.trim()}
                      onClick={() => void handleReviewRegistration(claim.id, false)}
                    >
                      <X size={16} />Reject
                    </button>
                    <button
                      type="button"
                      className="growth-primary"
                      disabled={busyId !== null}
                      onClick={() => void handleReviewRegistration(claim.id, true)}
                    >
                      <Check size={16} />Approve
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div>
          <h2>{taskForm.id ? `Edit voucher task #${taskForm.id}` : 'Create voucher task'}</h2>
          <p className="growth-muted">Social tasks credit a fixed {voucherMoney(100000)} voucher after admin approval.</p>
          <form className="growth-task-form" onSubmit={handleSaveTask}>
            <label>
              Platform
              <select
                value={taskForm.platform}
                onChange={(e) => setTaskForm({ ...taskForm, platform: e.target.value as (typeof PLATFORMS)[number] })}
              >
                {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label>
              Title
              <input
                required
                minLength={3}
                maxLength={191}
                placeholder="Follow HLS Nigeria on Instagram"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
              />
            </label>
            <label>
              Destination URL
              <input
                required
                type="url"
                placeholder="https://www.instagram.com/hls_nigeria"
                value={taskForm.destinationUrl}
                onChange={(e) => setTaskForm({ ...taskForm, destinationUrl: e.target.value })}
              />
            </label>
            <label>
              Ends at
              <input
                required
                type="datetime-local"
                value={taskForm.endsAt}
                onChange={(e) => setTaskForm({ ...taskForm, endsAt: e.target.value })}
              />
            </label>
            <label>
              Participant limit
              <input
                required
                type="number"
                min={1}
                max={1000000}
                value={taskForm.participantLimit}
                onChange={(e) => setTaskForm({ ...taskForm, participantLimit: e.target.value })}
              />
            </label>
            <label className="growth-checkbox-label">
              <input
                type="checkbox"
                checked={taskForm.isOpen}
                onChange={(e) => setTaskForm({ ...taskForm, isOpen: e.target.checked })}
              />
              Open for submissions
            </label>
            <div className="growth-review-actions">
              <button type="submit" className="growth-primary" disabled={taskSaving}>
                <Plus size={15} /> {taskSaving ? 'Saving...' : taskForm.id ? 'Update task' : 'Create task'}
              </button>
              {taskForm.id && (
                <button type="button" onClick={() => setTaskForm(emptyTaskForm())}>Cancel edit</button>
              )}
            </div>
          </form>

          <div className="growth-subsection">
            <h3>Existing voucher tasks</h3>
            <div className="growth-filter-bar">
              <select aria-label="Task platform filter" value={taskPlatform} onChange={(e) => { setTaskPlatform(e.target.value); setTaskPage(1); }}>
                <option value="">All platforms</option>
                {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <select aria-label="Task state filter" value={taskOpenFilter} onChange={(e) => { setTaskOpenFilter(e.target.value); setTaskPage(1); }}>
                <option value="">All states</option>
                <option value="true">Open</option>
                <option value="false">Closed</option>
              </select>
              <input
                aria-label="Search tasks"
                placeholder="Search title..."
                value={taskQuery}
                onChange={(e) => { setTaskQuery(e.target.value); setTaskPage(1); }}
              />
            </div>
            {taskLoading && <p role="status">Loading tasks...</p>}
            {!taskLoading && !tasks.length && <p className="growth-muted">No voucher tasks found.</p>}
            {tasks.map((task) => (
              <article className="growth-review" key={task.id}>
                <div>
                  <h3>{task.title}</h3>
                  <p>
                    {task.platform} · {voucherMoney(task.rewardKobo)} · {task.reserved}/{task.participantLimit} used ({task.placesLeft} left)
                  </p>
                  <p className="growth-muted">
                    {task.isOpen ? 'Open' : 'Closed'} · Ends {new Date(task.endsAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })}
                  </p>
                </div>
                <div className="growth-muted">{task.destinationUrl}</div>
                <div className="growth-review-actions">
                  <button
                    type="button"
                    onClick={() =>
                      setTaskForm({
                        id: task.id,
                        platform: task.platform,
                        title: task.title,
                        destinationUrl: task.destinationUrl,
                        endsAt: new Date(task.endsAt).toISOString().slice(0, 16),
                        participantLimit: String(task.participantLimit),
                        isOpen: task.isOpen,
                      })
                    }
                  >
                    <Pencil size={14} /> Edit
                  </button>
                </div>
              </article>
            ))}
            <Pager meta={taskMeta} onPage={setTaskPage} />
          </div>
        </div>
      )}

      {tab === 'redemptions' && (
        <div>
          <h2>Medication redemptions & pharmacy settlement</h2>
          <div className="growth-filter-bar">
            <select aria-label="Redemption status" value={redemptionStatus} onChange={(e) => { setRedemptionStatus(e.target.value); setRedemptionPage(1); }}>
              <option value="all">All statuses</option>
              <option value="pending_payment">Pending remaining payment</option>
              <option value="completed">Completed</option>
              <option value="refunded">Refunded</option>
            </select>
            <select aria-label="Settlement status" value={settlementFilter} onChange={(e) => { setSettlementFilter(e.target.value); setRedemptionPage(1); }}>
              <option value="all">All settlements</option>
              <option value="unsettled">Unsettled</option>
              <option value="settled">Settled</option>
            </select>
          </div>
          {redemptionLoading && <p role="status">Loading redemptions...</p>}
          {!redemptionLoading && !redemptions.length && <p className="growth-muted">No voucher redemptions yet.</p>}
          {redemptions.map((item) => (
            <article className="growth-review" key={item.id}>
              <div>
                <h3>{item.code} · {item.medicationName}</h3>
                <p>
                  Benfek: {item.benfek.firstName} {item.benfek.lastName} ({item.benfek.email}) · Pharmacy: {item.pharmacy.name}
                </p>
                <p className="growth-muted">
                  Voucher {voucherMoney(item.voucherAmountKobo)} / Total {voucherMoney(item.totalAmountKobo)} · Remaining {voucherMoney(item.remainingPaymentKobo)} ({item.remainingPaymentStatus}) · Status: {item.status} · Settlement: {item.settlementStatus}
                </p>
              </div>
              <div className="growth-inline-fields">
                {item.status === 'completed' && item.settlementStatus === 'unsettled' && (
                  <label>
                    Settlement ref (optional)
                    <input
                      placeholder="STL-BATCH-01"
                      value={settlementRefs[item.id] || ''}
                      onChange={(e) => setSettlementRefs({ ...settlementRefs, [item.id]: e.target.value })}
                    />
                  </label>
                )}
                {item.status !== 'refunded' && item.settlementStatus !== 'settled' && (
                  <label>
                    Refund reason
                    <input
                      placeholder="Reason to refund voucher"
                      value={refundReasons[item.id] || ''}
                      onChange={(e) => setRefundReasons({ ...refundReasons, [item.id]: e.target.value })}
                    />
                  </label>
                )}
              </div>
              <div className="growth-review-actions">
                {item.status === 'completed' && item.settlementStatus === 'unsettled' && (
                  <button
                    type="button"
                    className="growth-primary"
                    disabled={busyId !== null}
                    onClick={() => void handleSettle(item.id)}
                  >
                    Settle to pharmacy
                  </button>
                )}
                {item.status !== 'refunded' && item.settlementStatus !== 'settled' && (
                  <button
                    type="button"
                    disabled={busyId !== null || !(refundReasons[item.id]?.trim().length >= 3)}
                    onClick={() => void handleRefund(item.id)}
                  >
                    Refund
                  </button>
                )}
              </div>
            </article>
          ))}
          <Pager meta={redemptionMeta} onPage={setRedemptionPage} />
        </div>
      )}

      {tab === 'ledger' && (
        <div>
          <h2>Voucher ledger & audited reversals</h2>
          {settings?.manualLoadingEnabled ? (
            <form className="growth-task-form" onSubmit={handleManualCredit}>
              <label>
                Benfek email
                <input
                  required
                  type="email"
                  placeholder="benfek@example.com"
                  value={creditForm.email}
                  onChange={(e) => setCreditForm({ ...creditForm, email: e.target.value })}
                />
              </label>
              <label>
                Amount (NGN)
                <input
                  required
                  type="number"
                  min={1}
                  value={creditForm.amountNaira}
                  onChange={(e) => setCreditForm({ ...creditForm, amountNaira: e.target.value })}
                />
              </label>
              <label>
                Audit reason
                <input
                  required
                  minLength={3}
                  placeholder="Campaign bonus / support adjustment"
                  value={creditForm.reason}
                  onChange={(e) => setCreditForm({ ...creditForm, reason: e.target.value })}
                />
              </label>
              <div className="growth-review-actions">
                <button type="submit" className="growth-primary" disabled={busyId !== null}>
                  Load manual credit
                </button>
              </div>
            </form>
          ) : (
            <p className="growth-muted">Manual voucher loading is disabled. Enable it in Settings to load manual credits.</p>
          )}

          <div className="growth-filter-bar">
            <select aria-label="Entry type filter" value={ledgerType} onChange={(e) => { setLedgerType(e.target.value); setLedgerPage(1); }}>
              <option value="all">All entry types</option>
              <option value="task_reward">Task reward</option>
              <option value="registration_reward">Registration reward</option>
              <option value="manual_credit">Manual credit</option>
              <option value="redemption">Redemption</option>
              <option value="reversal">Reversal</option>
              <option value="refund">Refund</option>
            </select>
            <input
              aria-label="Search ledger"
              placeholder="Search user email or note..."
              value={ledgerQuery}
              onChange={(e) => { setLedgerQuery(e.target.value); setLedgerPage(1); }}
            />
          </div>

          {ledgerLoading && <p role="status">Loading ledger...</p>}
          {!ledgerLoading && !ledger.length && <p className="growth-muted">No voucher ledger entries found.</p>}
          {ledger.map((entry) => (
            <article className="growth-review" key={entry.id}>
              <div>
                <h3>
                  {entry.user.firstName} {entry.user.lastName} · {entry.amountKobo >= 0 ? '+' : ''}
                  {voucherMoney(entry.amountKobo)}
                </h3>
                <p>
                  {entry.entryType.replace(/_/g, ' ')} ({entry.status}) · {entry.user.email}
                </p>
                {entry.note && <p className="growth-muted">{entry.note}</p>}
                <p className="growth-muted">{new Date(entry.createdAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })}</p>
              </div>
              {entry.canReverse ? (
                <label>
                  Reversal reason
                  <input
                    placeholder="Reason for audited reversal"
                    value={reverseReasons[entry.id] || ''}
                    onChange={(e) => setReverseReasons({ ...reverseReasons, [entry.id]: e.target.value })}
                  />
                </label>
              ) : (
                <span className="growth-muted">{entry.isReversed ? 'Reversed' : 'Immutable entry'}</span>
              )}
              <div className="growth-review-actions">
                {entry.canReverse && (
                  <button
                    type="button"
                    disabled={busyId !== null || !(reverseReasons[entry.id]?.trim().length >= 3)}
                    onClick={() => void handleReverse(entry.id)}
                  >
                    Reverse
                  </button>
                )}
              </div>
            </article>
          ))}
          <Pager meta={ledgerMeta} onPage={setLedgerPage} />
        </div>
      )}

      {tab === 'settings' && (
        <div>
          <h2>Voucher policy settings</h2>
          {!settings ? (
            <p role="status">Loading settings...</p>
          ) : (
            <form className="growth-settings-form" onSubmit={handleSaveSettings}>
              <label className="growth-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.registrationRewardEnabled}
                  onChange={(e) => setSettings({ ...settings, registrationRewardEnabled: e.target.checked })}
                />
                Award once-only welcome voucher to newly registered unreferred Benfeks
              </label>
              <label>
                Unreferred registration voucher amount (NGN)
                <input
                  type="number"
                  min={0}
                  max={500000}
                  value={rewardNairaInput}
                  onChange={(e) => setRewardNairaInput(e.target.value)}
                />
              </label>
              <label className="growth-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.registrationRequiresApproval}
                  onChange={(e) => setSettings({ ...settings, registrationRequiresApproval: e.target.checked })}
                />
                Require admin approval before unreferred welcome vouchers become spendable
              </label>
              <label className="growth-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.manualLoadingEnabled}
                  onChange={(e) => setSettings({ ...settings, manualLoadingEnabled: e.target.checked })}
                />
                Allow manual admin voucher loading (audited credits)
              </label>
              <label className="growth-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.pendingCountsTowardCapacity}
                  onChange={(e) => setSettings({ ...settings, pendingCountsTowardCapacity: e.target.checked })}
                />
                Count pending submissions toward social task participant capacity
              </label>
              <div className="growth-review-actions">
                <button type="submit" className="growth-primary" disabled={settingsSaving}>
                  {settingsSaving ? 'Saving...' : 'Save voucher settings'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
