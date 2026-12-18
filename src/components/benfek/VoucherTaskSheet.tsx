import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Clock, ExternalLink, Facebook, Instagram, Music2, X } from 'lucide-react';
import { VoucherTask, voucherMoney, voucherService } from '@/services/voucherService';
import './voucher-task-sheet.css';

interface Draft {
  taskId: number;
  opened: boolean;
  handle: string;
  key: string;
}

export function VoucherPlatformIcon({ platform }: { platform: string }) {
  const Icon = platform.toLowerCase() === 'instagram' ? Instagram
    : platform.toLowerCase() === 'facebook' ? Facebook : Music2;
  return <Icon aria-hidden="true" size={24} />;
}

function readDraft(key: string): Draft | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && Number.isSafeInteger(value.taskId) && typeof value.opened === 'boolean'
      && typeof value.handle === 'string' && typeof value.key === 'string' ? value : null;
  } catch { return null; }
}

export function VoucherTaskSheet({ userId, selectedTask, onDismiss, onSubmitted }: {
  userId: string;
  selectedTask: VoucherTask | null;
  onDismiss: () => void;
  onSubmitted: () => Promise<void>;
}) {
  const storageKey = `hls-voucher-task:${userId}`;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [task, setTask] = useState<VoucherTask | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [viewport, setViewport] = useState({ height: window.innerHeight, bottom: 0 });
  const busyRef = useRef(false);
  const content = useRef<HTMLDivElement>(null);

  const save = useCallback((value: Draft | null) => {
    setDraft(value);
    try {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
    } catch { /* The task still works when device storage is unavailable. */ }
  }, [storageKey]);

  useEffect(() => {
    let alive = true;
    const restore = async () => {
      if (document.visibilityState === 'hidden') return;
      const saved = readDraft(storageKey);
      if (!saved || busyRef.current) return;
      try {
        const current = await voucherService.task(saved.taskId);
        if (!alive) return;
        if (current.status === 'pending_review' || current.status === 'approved') {
          try { localStorage.removeItem(storageKey); } catch { /* Best effort. */ }
          setDraft(null);
          return;
        }
        setTask(current); setDraft(saved); setSubmitted(false); setVisible(true);
      } catch (error) {
        if (isAxiosError(error) && [403, 404].includes(error.response?.status || 0)) {
          try { localStorage.removeItem(storageKey); } catch { /* Best effort. */ }
          if (alive) { setDraft(null); setTask(null); setVisible(false); setError(''); }
          return;
        }
        // Keep the draft for a later retry instead of dropping an unfinished task.
        if (alive) setError('Could not restore your task. Try opening it again.');
      }
    };
    setTask(null); setDraft(null); setVisible(false);
    void restore();
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', restore);
    return () => {
      alive = false;
      window.removeEventListener('pageshow', restore);
      document.removeEventListener('visibilitychange', restore);
    };
  }, [storageKey]);

  useEffect(() => {
    if (!selectedTask) return;
    const saved = readDraft(storageKey);
    const value = saved?.taskId === selectedTask.id ? saved : {
      taskId: selectedTask.id, opened: false, handle: selectedTask.handle || '', key: crypto.randomUUID(),
    };
    if (selectedTask.status === 'pending_review' || selectedTask.status === 'approved') {
      save(null); setDraft(value);
    } else save(value);
    setTask(selectedTask); setSubmitted(false); setError(''); setVisible(true);
  }, [selectedTask, storageKey, save]);

  useEffect(() => {
    const update = () => {
      const visual = window.visualViewport;
      setViewport({ height: visual?.height || window.innerHeight,
        bottom: visual ? Math.max(0, window.innerHeight - visual.height - visual.offsetTop) : 0 });
      requestAnimationFrame(() => {
        if (content.current?.contains(document.activeElement)) {
          document.activeElement?.scrollIntoView({ block: 'nearest' });
        }
      });
    };
    update();
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);

  const dismiss = (clear: boolean) => {
    if (busyRef.current) return;
    if (clear) save(null);
    setVisible(false); onDismiss();
  };
  if (!task) return error ? <p role="alert">{error}</p> : null;
  const platform = task.platform.charAt(0).toUpperCase() + task.platform.slice(1);
  const pending = submitted || task.status === 'pending_review';
  const expired = task.status === 'expired' || new Date(task.endsAt).getTime() <= Date.now();
  const reason = expired ? 'This task has expired.' : !task.isOpen ? 'This task is closed.'
    : task.status === 'approved' ? 'You have already been rewarded for this task.'
    : task.placesLeft <= 0 ? 'Fully claimed. No places left.' : '';
  const openPlatform = async () => {
    if (!draft || reason || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    // Open the window during the user gesture so mobile popup blocking does not discard it.
    const target = window.open('about:blank', '_blank');
    if (target) target.opener = null;
    try {
      const { destinationUrl } = await voucherService.open(task.id);
      const url = new URL(destinationUrl);
      if (url.protocol !== 'https:') throw new Error('Invalid destination');
      save({ ...draft, opened: true });
      if (target) target.location.replace(url.href);
      else window.location.assign(url.href);
    } catch {
      target?.close(); setError('Could not open this task. Please try again.');
    } finally { busyRef.current = false; setBusy(false); }
  };
  const submit = async () => {
    if (!draft?.opened || !draft.handle.trim().replace(/^@/, '') || reason || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      await voucherService.submit(task.id, draft.handle.trim(), draft.key);
      setSubmitted(true);
      try { localStorage.removeItem(storageKey); } catch { /* Best effort. */ }
      // A refresh failure must not turn an accepted submission into a failed submit.
      await onSubmitted().catch(() => setError('Submitted. Refresh the voucher to update your balance.'));
    } catch {
      setError('Could not submit this task. Please try again.');
    } finally { busyRef.current = false; setBusy(false); }
  };

  return <Dialog.Root open={visible} onOpenChange={open => { if (!open) dismiss(false); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="voucher-sheet-overlay" />
      <Dialog.Content ref={content} className="voucher-task-sheet" style={{ bottom: viewport.bottom,
        maxHeight: Math.max(180, viewport.height - 16) }}>
        <div className="voucher-sheet-grip" />
        <header className="voucher-sheet-heading">
          <span className="voucher-platform"><VoucherPlatformIcon platform={task.platform} /></span>
          <div><Dialog.Title>{pending ? 'Pending review' : task.title}</Dialog.Title>
            <Dialog.Description>{platform}</Dialog.Description></div>
          <button type="button" aria-label="Close task" title="Close task" disabled={busy} onClick={() => dismiss(true)}><X /></button>
        </header>
        <div className="voucher-sheet-body">
          {pending ? <div className="voucher-pending" role="status">
            <Clock size={40} aria-hidden="true" />
            <p>{platform} &middot; {voucherMoney(task.rewardKobo)} &middot; @{(draft?.handle || task.handle || '').replace(/^@/, '')}</p>
            <p>Your voucher update will be done as soon as we confirm.</p>
          </div> : <>
            <dl className="voucher-task-tiles">
              <div><dt>Reward</dt><dd>{voucherMoney(task.rewardKobo)}</dd></div>
              <div><dt>Ends</dt><dd>{new Date(task.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</dd></div>
              <div><dt>Places left</dt><dd>{task.placesLeft}</dd></div>
            </dl>
            {reason && <p className="voucher-task-warning" role="status">{reason}</p>}
            {task.status === 'rejected' && <p className="voucher-task-warning">{task.rejectReason || 'Your submission was not approved.'}</p>}
            <div className="voucher-task-step">
              <span className="voucher-step-number">{draft?.opened ? <Check size={16} /> : '1'}</span>
              <div><strong>{draft?.opened ? `Opened ${platform}` : `Open ${platform}`}</strong>
                <button type="button" className="voucher-open" disabled={!!reason || busy} onClick={openPlatform}>
                  {draft?.opened ? 'Open again' : `Open ${platform}`}<ExternalLink size={16} />
                </button></div>
            </div>
            <div className="voucher-task-step">
              <span className="voucher-step-number">2</span>
              <div><label htmlFor="voucher-handle">Your {platform} username</label>
                <input id="voucher-handle" value={draft?.handle || ''} placeholder="@yourname" autoComplete="off"
                  maxLength={100} disabled={!!reason || busy} onChange={event => {
                    if (draft) save({ ...draft, handle: event.target.value, key: crypto.randomUUID() });
                  }} /></div>
            </div>
          </>}
          {error && <p className="voucher-task-warning" role="alert">{error}</p>}
        </div>
        <footer className="voucher-sheet-footer">
          {!pending && <p>By tapping Done, you confirm you followed with this account.</p>}
          <button type="button" className="voucher-primary" disabled={busy || (!pending && (!!reason || !draft?.opened || !draft.handle.trim().replace(/^@/, '')))}
            onClick={() => pending ? dismiss(true) : void submit()}>{pending ? 'OK' : busy ? 'Please wait...' : 'Done'}</button>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
