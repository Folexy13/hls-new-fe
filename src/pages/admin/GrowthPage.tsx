import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { BarChart3, Check, ChevronRight, Clock, Download, Home, Layers, LogOut, Menu, MessageCircle, Radio, RefreshCw, Tag, Users, X } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { growthService, GrowthData, VoucherReview } from '@/services/growthService';
import { useStore } from '@/store/useStore';
import logo from '@/images/logo.jpg';
import './growth.css';

const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const period = (days: number) => ({ start: new Date(Date.parse(today()) - (days - 1) * 86400000).toISOString().slice(0, 10), end: today() });
const count = (value: number | null) => value === null ? 'Unavailable' : value.toLocaleString('en-NG');
const money = (value: number | null) => value === null ? 'Unavailable' : new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value / 100);
const stamp = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const errorMessage = (error: unknown) => {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return 'Your session could not be verified. Please sign out and sign in again.';
    if (error.response?.status === 403) return 'Your account does not have administrator access to this dashboard.';
    if (typeof error.response?.data?.message === 'string') return error.response.data.message;
  }
  return 'Unable to load growth data. Please try again.';
};
const views = [
  { key: 'overview', label: 'Overview', icon: Home }, { key: 'registrations', label: 'Registrations', icon: Users },
  { key: 'products', label: 'Products', icon: Layers }, { key: 'vouchers', label: 'Vouchers', icon: Tag },
  { key: 'channels', label: 'Channels', icon: Radio }, { key: 'reports', label: 'Reports', icon: BarChart3 },
];

function RegistrationChart({ data, total, principal = false }: { data: GrowthData; total: boolean; principal?: boolean }) {
  const key = principal ? total ? 'principals' : 'newPrincipals' : total ? 'benfeks' : 'newBenfeks';
  return <div className="growth-chart" aria-label={`${principal ? 'Principals' : 'Benfeks'} ${total ? 'cumulative registrations' : 'new registrations'}`}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data.growth} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#e4e8e5" vertical={false} />
        <XAxis dataKey="day" tickFormatter={stamp} minTickGap={35} tick={{ fontSize: 11 }} />
        <YAxis allowDecimals={false} width={45} tick={{ fontSize: 11 }} domain={[0, 'auto']} />
        <Tooltip labelFormatter={stamp} formatter={(value: number) => [count(value), principal ? 'Principals' : 'Benfeks']} />
        <Line type="monotone" dataKey={key} name={principal ? 'Principals' : 'Benfeks'} stroke={principal ? '#2479d7' : '#078644'} strokeWidth={2}
          dot={data.growth.length < 15} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}

function Metric({ title, value, detail, previous, compare, previousLabel = 'Previous period' }: { title: string; value: string; detail: string; previous?: number | string; compare: boolean; previousLabel?: string }) {
  return <article className="growth-metric"><h2>{title}</h2><strong>{value}</strong><p>{detail}</p>
    {compare && previous !== undefined && <small>{previousLabel}: {typeof previous === 'number' ? count(previous) : previous}</small>}</article>;
}

export default function GrowthPage() {
  const [search, setSearch] = useSearchParams();
  const view = views.some(item => item.key === search.get('view')) ? search.get('view')! : 'overview';
  const [menu, setMenu] = useState(false), [preset, setPreset] = useState('30');
  const [range, setRange] = useState(() => period(30));
  const [draftRange, setDraftRange] = useState(range);
  const [compare, setCompare] = useState(true), [total, setTotal] = useState(true);
  const [data, setData] = useState<GrowthData | null>(null), [loading, setLoading] = useState(true);
  const [error, setError] = useState(''), [revision, setRevision] = useState(0), [exporting, setExporting] = useState(false);
  const [snapshotOpen, setSnapshotOpen] = useState(false), [saving, setSaving] = useState(false), [snapshotError, setSnapshotError] = useState('');
  const [reviews, setReviews] = useState<VoucherReview[]>([]), [reviewError, setReviewError] = useState(''), [reviewLoading, setReviewLoading] = useState(false);
  const [reason, setReason] = useState<Record<number, string>>({}), [reviewBusy, setReviewBusy] = useState<number | null>(null);
  const logout = useStore(state => state.logout);
  const go = (key: string) => { setSearch(key === 'overview' ? {} : { view: key }); setMenu(false); };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    growthService.overview(range.start, range.end, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [range, revision]);

  useEffect(() => {
    if (view !== 'vouchers') return;
    const controller = new AbortController(); setReviewError(''); setReviewLoading(true);
    growthService.reviews(controller.signal).then(items => { if (!controller.signal.aborted) setReviews(items); })
      .catch(error => { if (!controller.signal.aborted) setReviewError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setReviewLoading(false); });
    return () => controller.abort();
  }, [view, revision]);

  const exportReport = async () => {
    setExporting(true);
    try {
      const blob = await growthService.export(range.start, range.end);
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = `hls-growth-${range.start}-${range.end}.csv`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(errorMessage(error)); } finally { setExporting(false); }
  };
  const review = async (id: number, approve: boolean) => {
    setReviewBusy(id); setReviewError('');
    try { await growthService.review(id, approve, reason[id]); setRevision(value => value + 1); }
    catch (error) { setReviewError(errorMessage(error)); } finally { setReviewBusy(null); }
  };
  const snapshot = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setSnapshotError('');
    const form = new FormData(event.currentTarget);
    try {
      await growthService.snapshot(String(form.get('platform')), String(form.get('observedOn')), Number(form.get('followers')));
      setSnapshotOpen(false); setRevision(value => value + 1);
    } catch (error) { setSnapshotError(errorMessage(error)); } finally { setSaving(false); }
  };

  const registrations = data && <section className="growth-section" id="registrations">
    <div className="growth-section-heading"><h2>Registration growth</h2><div className="growth-segment" aria-label="Registration display">
      <button aria-pressed={!total} onClick={() => setTotal(false)}>New</button><button aria-pressed={total} onClick={() => setTotal(true)}>Total</button>
    </div></div>
    <div className="growth-legend"><span className="growth-dot" />Benfeks <small>{total ? 'Cumulative registrations' : 'Daily registrations'}</small></div>
    <RegistrationChart data={data} total={total} />
    <div className="growth-legend"><span className="growth-dot blue" />Principals</div>
    <RegistrationChart data={data} total={total} principal />
  </section>;

  const channels = data && <section className="growth-section" id="channels">
    <div className="growth-section-heading"><h2>Social audience</h2><button className="growth-text-button" onClick={() => setSnapshotOpen(value => !value)}>{snapshotOpen ? 'Cancel' : 'Add snapshot'}</button></div>
    <p className="growth-muted">Follower snapshots</p>
    <table className="growth-table"><thead><tr><th>Platform</th><th>Followers</th><th>Change</th></tr></thead><tbody>
      {data.social.map(channel => <tr key={channel.platform}><th>{channel.platform}<small>{channel.observedOn ? `${stamp(channel.observedOn)} · ${channel.source}` : 'No snapshot'}</small></th>
        <td>{count(channel.followers)}</td><td className={channel.change !== null && channel.change >= 0 ? 'growth-positive' : ''}>{channel.change !== null && channel.change > 0 ? '+' : ''}{count(channel.change)}</td></tr>)}
    </tbody></table>
    <div className="growth-row"><span>Approved social tasks</span><strong>{count(data.voucher.approvedFollows)}</strong></div>
    {snapshotOpen && <form className="growth-snapshot" onSubmit={snapshot}>
      <label>Platform<select name="platform" required>{['Instagram', 'Facebook', 'TikTok', 'YouTube'].map(platform => <option key={platform}>{platform}</option>)}</select></label>
      <label>Snapshot date<input name="observedOn" type="date" required max={today()} defaultValue={today()} /></label>
      <label>Followers<input name="followers" type="number" min="0" max="2147483647" step="1" required /></label>
      {snapshotError && <p role="alert" className="growth-error">{snapshotError}</p>}
      <button className="growth-primary" disabled={saving}>{saving ? 'Saving...' : 'Save snapshot'}</button>
    </form>}
  </section>;

  const activation = data && <section className="growth-section"><h2>New Benfek activation</h2>
    <p className="growth-muted">Users registered in this period</p>
    {[['Registered', data.activation.registered], ['Assessment', data.activation.assessed], ['Pharmacy connected', data.activation.connected], ['First paid order', data.activation.purchased]].map(([label, amount]) =>
      <div className="growth-activation-row" key={label}><span>{label}</span><div className="growth-bar"><span style={{ width: `${data.activation.registered ? Math.min(100, Number(amount) / data.activation.registered * 100) : 0}%` }} /></div><strong>{count(Number(amount))}</strong></div>)}
    <p className="growth-positive">{data.activation.registered ? Math.round(data.activation.purchased / data.activation.registered * 100) : 0}% first-purchase conversion</p>
  </section>;

  const vouchers = data && <section className="growth-section"><h2>Voucher performance</h2>
    <div className="growth-row"><span>Approved credits</span><strong>{money(data.voucher.approvedKobo)}</strong></div>
    <div className="growth-row"><span>Redeemed</span><strong>{money(data.voucher.redeemedKobo)}</strong></div>
    <div className="growth-row"><span>Net voucher movement</span><strong>{money(data.voucher.netMovementKobo)}</strong></div>
    <div className="growth-row"><span>Awaiting review · period</span><strong>{count(data.voucher.pending)}</strong></div>
    <p className="growth-muted">Selected period. Movement is not the closing balance.</p>
  </section>;

  return <div className="growth-shell">
    <header className="growth-mobile-header"><button aria-label="Toggle navigation" title="Toggle navigation" onClick={() => setMenu(!menu)}><Menu /></button><img src={logo} alt="HLS" /><Link to="/admin/inbox" title="WhatsApp Inbox" aria-label="WhatsApp Inbox"><MessageCircle /></Link></header>
    {menu && <button className="growth-nav-overlay" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={`growth-sidebar ${menu ? 'is-open' : ''}`}><Link to="/admin/growth"><img src={logo} alt="HLS" /></Link>
      <nav aria-label="Growth navigation">{views.map(item => <button key={item.key} aria-current={view === item.key ? 'page' : undefined} onClick={() => go(item.key)}><item.icon size={19} />{item.label}</button>)}</nav>
      <Link className="growth-inbox-link" to="/admin/inbox"><MessageCircle size={18} />WhatsApp Inbox</Link>
      <button className="growth-logout" onClick={logout}><LogOut size={18} />Log out</button>
    </aside>
    <main className="growth-main">
      <header className="growth-header"><div><h1>{view === 'overview' ? 'Growth overview' : views.find(item => item.key === view)?.label}</h1>
        <p>Account totals through {stamp(range.end)} · Activity for selected period</p></div>
        <div className="growth-toolbar">
          <select aria-label="Reporting period" value={preset} onChange={event => {
            const value = event.target.value; setPreset(value);
            if (value !== 'custom') { const next = period(Number(value)); setRange(next); setDraftRange(next); }
          }}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom dates</option></select>
          <label className="growth-compare">Compare<input type="checkbox" role="switch" checked={compare} onChange={event => setCompare(event.target.checked)} /></label>
          <button title="Refresh metrics" aria-label="Refresh metrics" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={18} /></button>
          <button title="Export CSV" aria-label="Export CSV" disabled={loading || exporting || !data} onClick={exportReport}><Download size={18} /></button>
        </div>
      </header>
      {preset === 'custom' && <form className="growth-date-form" onSubmit={event => { event.preventDefault(); setRange(draftRange); }}>
        <label>From<input type="date" value={draftRange.start} max={draftRange.end} required onChange={event => setDraftRange({ ...draftRange, start: event.target.value })} /></label>
        <label>To<input type="date" value={draftRange.end} min={draftRange.start} max={today()} required onChange={event => setDraftRange({ ...draftRange, end: event.target.value })} /></label><button className="growth-primary">Apply</button>
      </form>}
      {error && <div className="growth-error" role="alert">{error}<button onClick={() => setRevision(value => value + 1)}>Try again</button></div>}
      {loading && <div role="status" className="growth-loading">Loading growth overview...</div>}
      {!loading && !error && data && <>
        <div className="growth-period-note">{stamp(data.range.start)} – {stamp(data.range.end)} · Africa/Lagos{compare && ` · Previous: ${stamp(data.range.previousStart)} – ${stamp(new Date(Date.parse(data.range.start) - 86400000).toISOString().slice(0, 10))}`}</div>
        <div className="growth-metrics">
          <Metric title="Total Benfeks" value={count(data.totals.benfeks.total)} detail={`+${count(data.totals.benfeks.added)} this period`} previous={data.totals.benfeks.previous} previousLabel="Previous new" compare={compare} />
          <Metric title="Total principals" value={count(data.totals.principals.total)} detail={`+${count(data.totals.principals.added)} this period`} previous={data.totals.principals.previous} previousLabel="Previous new" compare={compare} />
          <Metric title="Active products" value={count(data.totals.activeProducts)} detail={`${count(data.totals.uploadedProducts)} uploaded · current`} compare={false} />
          <Metric title="Vouchers claimed" value={count(data.activity.vouchersClaimed)} detail="Unique users · period" previous={data.activity.previousVouchersClaimed} compare={compare} />
          <Metric title="Paid orders" value={count(data.activity.paidOrders)} detail="Selected period" previous={data.activity.previousPaidOrders} compare={compare} />
          <Metric title="Gross sales" value={money(data.activity.grossSalesKobo)} detail="Not HLS revenue" previous={money(data.activity.previousGrossSalesKobo)} compare={compare} />
        </div>
        {view === 'overview' && <><div className="growth-two-column">{registrations}{channels}</div><div className="growth-two-column even">{activation}{vouchers}</div>
          <button className="growth-review-banner" onClick={() => go('vouchers')}><Clock size={18} /><strong>{count(data.voucher.pending)} period submissions awaiting review</strong><span>Review</span><ChevronRight size={18} /></button></>}
        {view === 'registrations' && <>{registrations}<div className="growth-two-column even">{activation}<section className="growth-section"><h2>Registered accounts</h2><table className="growth-table"><thead><tr><th>Role</th><th>Total</th><th>New</th></tr></thead><tbody>{data.totals.roles.map(role => <tr key={role.role}><th>{role.role}</th><td>{count(role.total)}</td><td>{count(role.added)}</td></tr>)}</tbody></table></section></div></>}
        {view === 'products' && <section className="growth-section"><h2>Product inventory · current</h2><table className="growth-table"><thead><tr><th>Status</th><th>Product records</th></tr></thead><tbody>{data.totals.productStatuses.map(row => <tr key={row.status}><th>{row.status.replace(/_/g, ' ')}</th><td>{count(row.count)}</td></tr>)}</tbody></table>{!data.totals.productStatuses.length && <p className="growth-muted">No products yet</p>}</section>}
        {view === 'channels' && channels}
        {view === 'vouchers' && <>{vouchers}<section className="growth-section"><h2>Review queue · all pending submissions</h2>
          {reviewError && <p className="growth-error" role="alert">{reviewError}</p>}
          {reviewLoading && <p role="status">Loading submissions...</p>}
          {!reviewLoading && !reviewError && !reviews.length && <p className="growth-muted">No submissions awaiting review</p>}
          {reviews.map(item => <article className="growth-review" key={item.id}>
            <div><h3>{item.user.firstName} {item.user.lastName}</h3><p>{item.task.title} · {item.handle}</p></div>
            <label>Rejection reason<input maxLength={500} value={reason[item.id] || ''} onChange={event => setReason({ ...reason, [item.id]: event.target.value })} /></label>
            <div className="growth-review-actions"><button disabled={reviewBusy !== null || !reason[item.id]?.trim()} onClick={() => review(item.id, false)}><X size={16} />Reject</button>
              <button className="growth-primary" disabled={reviewBusy !== null} onClick={() => review(item.id, true)}><Check size={16} />Approve</button></div>
          </article>)}
        </section></>}
        {view === 'reports' && <section className="growth-section"><div className="growth-section-heading"><h2>Growth report</h2><button className="growth-primary" disabled={exporting} onClick={exportReport}><Download size={16} />Export CSV</button></div>
          <h3>Metric definitions</h3><ul className="growth-definitions">{data.definitions.map(definition => <li key={definition}>{definition}</li>)}</ul></section>}
        <footer className="growth-updated">Updated {new Date(data.generatedAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })} WAT · <button onClick={() => go('reports')}>Metric definitions</button></footer>
      </>}
    </main>
    <nav className="growth-mobile-nav" aria-label="Mobile growth navigation">{views.filter(item => ['overview', 'registrations', 'reports'].includes(item.key)).map(item => <button key={item.key} aria-current={view === item.key ? 'page' : undefined} onClick={() => go(item.key)}><item.icon size={20} />{item.key === 'registrations' ? 'Growth' : item.label}</button>)}</nav>
  </div>;
}
