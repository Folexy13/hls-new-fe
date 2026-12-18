import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { VoucherPlatformIcon, VoucherTaskSheet } from '@/components/benfek/VoucherTaskSheet';
import { VoucherSummary, VoucherTask, voucherMoney, voucherService } from '@/services/voucherService';

const VoucherPage: React.FC = () => {
  const userId = String(useStore(state => state.user?.id) || '');
  const [summary, setSummary] = useState<VoucherSummary | null>(null);
  const [tasks, setTasks] = useState<VoucherTask[]>([]);
  const [selected, setSelected] = useState<VoucherTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    try {
      const [nextSummary, nextTasks] = await Promise.all([voucherService.summary(), voucherService.tasks()]);
      setSummary(nextSummary); setTasks(nextTasks);
    } catch { setFailed(true); throw new Error('Voucher unavailable'); }
    finally { setLoading(false); }
  }, [userId]);
  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  return (
    <div className="min-h-screen bg-white px-4 pt-6 pb-24">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="text-2xl font-bold text-gray-950 mb-6">Voucher</h1>
        {loading && <div role="status" className="h-36 animate-pulse rounded-lg bg-gray-100"><span className="sr-only">Loading voucher</span></div>}
        {failed && <div role="alert" className="py-5 text-sm text-red-800">
          Couldn't load your voucher.
          <button className="ml-3 inline-flex items-center gap-2 underline" onClick={() => void refresh().catch(() => undefined)}><RefreshCw size={16} />Try again</button>
        </div>}
        {summary && <section aria-label="Voucher balance" className="rounded-lg bg-green-800 p-6 text-white">
          <p className="text-sm">Approved balance</p>
          <p className="text-4xl font-bold mt-2 mb-5">{voucherMoney(summary.approvedKobo)}</p>
          <div className="flex flex-wrap justify-between gap-3 text-sm"><span>{voucherMoney(summary.pendingKobo)} pending</span><span>For medication only</span></div>
        </section>}
        {!loading && !failed && <section aria-label="Voucher tasks" className="mt-8">
          <h2 className="font-semibold text-green-800 pb-3 border-b">Tasks</h2>
          {tasks.length === 0 && <p className="py-10 text-center text-gray-600">No tasks right now</p>}
          {tasks.map(task => <button key={task.id} className="flex w-full items-center gap-3 border-b py-5 text-left" onClick={() => setSelected(task)}>
            <span className="voucher-platform"><VoucherPlatformIcon platform={task.platform} /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{task.title}</span><span className="text-sm text-gray-600">{voucherMoney(task.rewardKobo)}</span></span>
            <span className="text-sm text-green-800">{task.status === 'pending_review' ? 'Pending' : task.status === 'approved' ? 'Approved' : task.status === 'rejected' ? 'Rejected' : task.status === 'expired' ? 'Expired' : task.placesLeft <= 0 ? 'Full' : 'Start'}</span><ChevronRight size={16} />
          </button>)}
        </section>}
        {userId && <VoucherTaskSheet key={userId} userId={userId} selectedTask={selected} onDismiss={() => setSelected(null)} onSubmitted={refresh} />}
      </div>
    </div>
  );
};

export default VoucherPage;

