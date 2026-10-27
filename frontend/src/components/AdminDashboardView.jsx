import { ArrowRight, CalendarDays, CheckCheck, ChevronLeft, ChevronRight, Clock3, FileOutput, MessageSquare, RefreshCw, User } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '../services/api.js';
import { navigate } from '../utils/navigation.js';
import { malaysiaToday, shiftDashboardDate } from '../utils/adminDashboard.js';
import { dashboardPendingSections, ISSUE_COLORS, ISSUE_LABELS, peakBucket, roomChartRows, roomChartScale, validDashboardDates } from '../utils/adminOperations.js';
import { useAdminDashboardMotion, useMetricSpotlight } from '../hooks/useAdminDashboardMotion.js';
import { DashboardGreeting } from './DashboardStatus.jsx';
import { Spinner } from './Spinner.jsx';
import { StaffIssueCard } from './StaffIssueCard.jsx';
import { StaffDisputeDetailModal } from './StaffDisputeDetailModal.jsx';
import JellyRadio from './JellyRadio.jsx';
import { courierBadgeStyle, courierCode } from '../utils/courierBadges.js';
import { disputeStatusLabel } from '../utils/disputes.js';
import { dashboardParcelLink } from '../utils/parcelListFilters.js';

const number = (value) => (Number(value) || 0).toLocaleString('en-MY');
const parcelDate = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
};
const parcelStatus = (parcel) => {
  const status = parcel.display_status || (parcel.is_overdue ? 'OVERDUE' : parcel.status);
  if (status === 'COLLECTED') return { label: 'Collected', tone: 'collected' };
  if (status === 'OVERDUE') return { label: 'Overdue', tone: 'overdue' };
  return { label: 'Awaiting', tone: 'pending' };
};
function Panel({ title, tools, children, className = '', description, busy = false, disabled = false }) {
  return <section className={'adm-panel ' + className} aria-label={title} aria-busy={busy}><header className="adm-panel-heading"><div className="ops-panel-title"><div><h2>{title}</h2>{busy && <span className="ops-section-status" role="status"><Spinner label={'Updating ' + title.toLowerCase() + '...'} /></span>}</div>{description && <p>{description}</p>}</div>{tools}</header><fieldset className="ops-panel-content" disabled={disabled}>{children}</fieldset></section>;
}
function OverviewRoomFilter({ value, rooms, onChange }) {
  return <div className={'ops-overview-filter' + (rooms.length <= 3 ? ' is-compact' : '')}>
    {rooms.length <= 3 && <JellyRadio className="ops-room-options" ariaLabel="Parcel room selection" value={value} onChange={onChange}
      items={[{ value: '', label: 'All rooms' }, ...rooms.map(room => ({ value: room.id, label: room.name + (room.is_active ? '' : ' (inactive)') })),
        ...(value === 'unassigned' ? [{ value: 'unassigned', label: 'Not Assigned' }] : [])]} />}
    <label className="ops-select ops-overview-select"><span className="sr-only">Parcel room</span><select aria-label="Parcel room" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">All rooms</option>{rooms.map((room) => <option value={room.id} key={room.id}>{room.name}{room.is_active ? '' : ' (inactive)'}</option>)}<option value="unassigned">Not Assigned</option>
    </select></label>
  </div>;
}
function Metric({ label, value, tone, href }) {
  const valueRef = useRef(null), spotlightRef = useMetricSpotlight();
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return;
    const animation = valueRef.current?.animate([{ opacity: .4, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.23,1,.32,1)' });
    return () => animation?.cancel();
  }, [value]);
  return <a href={href} onClick={event => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(href); } }} ref={spotlightRef} className={'adm-metric ops-metric ' + tone} aria-label={label}>
    <span className="ops-metric-illustration" aria-hidden="true"><span className="ops-metric-artwork" /></span>
    <div className="ops-metric-copy"><strong><span ref={valueRef} className="adm-number-current">{number(value)}</span></strong><span>{label}</span></div>
  </a>;
}
export function ParcelSummary({ summary, rooms, roomId, onRoomChange, day, busy = false }) {
  return <>
    <header className="adm-summary-heading ops-overview-heading"><div className="ops-overview-title"><h2>Parcel Summary</h2></div><div className="ops-overview-tools"><OverviewRoomFilter rooms={rooms} value={roomId} onChange={onRoomChange} /></div></header>
    <div className="adm-metrics ops-parcel-metrics" aria-busy={busy}>
      <Metric label="Registered Today" value={summary.received_today} tone="blue" href={dashboardParcelLink('registered', roomId, day)} />
      <Metric label="Collected Today" value={summary.collected_today} tone="green" href={dashboardParcelLink('collected', roomId, day)} />
      <Metric label="Awaiting Collection" value={summary.awaiting_collection} tone="amber" href={dashboardParcelLink('awaiting', roomId, day)} />
      <Metric label="Overdue" value={summary.overdue} tone="rose" href={dashboardParcelLink('overdue', roomId, day)} />
    </div>
  </>;
}
function DateRange({ name, from, to, onApply }) {
  const [draft, setDraft] = useState({ from, to }), [error, setError] = useState('');
  return <form className="ops-date-range" onSubmit={(event) => { event.preventDefault(); if (!validDashboardDates(draft.from, draft.to)) { setError('Choose a date range of up to 366 days.'); return; } setError(''); onApply(draft); }}>
    <label>From<input type="date" aria-label={name + ' start date'} required value={draft.from} onChange={(event) => { const value = event.target.value; setDraft((current) => ({ ...current, from: value })); }} /></label>
    <label>To<input type="date" aria-label={name + ' end date'} required min={draft.from} value={draft.to} onChange={(event) => { const value = event.target.value; setDraft((current) => ({ ...current, to: value })); }} /></label>
    <button type="submit" className="adm-secondary" aria-label={'Apply ' + name.toLowerCase() + ' dates'}><CalendarDays size={14} />Apply</button>
    {error && <p className="ops-error" role="alert">{error}</p>}
  </form>;
}
function ChartData({ headings, rows }) {
  return <details className="adm-data"><summary>View chart data</summary><div className="adm-table-scroll compact-table-frame" tabIndex={0}><table className="system-compact-table"><thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value}</td>)}</tr>)}</tbody></table></div></details>;
}
function RoomChart({ rows }) {
  const [filter, setFilter] = useState('ALL'), [activeRoom, setActiveRoom] = useState(null);
  const tooltipId = useId();
  const visible = roomChartRows(rows, filter), { ceiling, ticks } = roomChartScale(visible);
  const visibleTotal = visible.reduce((total, row) => total + Number(row.visible_total || 0), 0);
  const motion = useAdminDashboardMotion('room-stacks', JSON.stringify([filter, visible]));
  return <Panel title="Uncollected Parcels by Room" description={`${number(visibleTotal)} shown across ${number(visible.length)} ${visible.length === 1 ? 'room' : 'rooms'}`} tools={<div className="ops-room-controls"><JellyRadio ariaLabel="Room chart view" value={filter} items={[{ value: 'ALL', label: 'All' }, { value: 'PENDING', label: 'Awaiting' }, { value: 'OVERDUE', label: 'Overdue' }]} onChange={value => { setFilter(value); setActiveRoom(null); }} /></div>}>
    <div className="ops-legend">{filter !== 'OVERDUE' && <span><i className="pending" />Awaiting Collection</span>}{filter !== 'PENDING' && <span><i className="overdue" />Overdue</span>}</div>
    {visible.length ? <div ref={motion} className="ops-room-chart" role="group" aria-label="Uncollected parcel counts by room">
      <div className="ops-room-rows"><div className="ops-room-grid" aria-hidden="true">{ticks.map((tick) => <i key={tick} style={{ left: tick / ceiling * 100 + '%' }} />)}</div>
        {visible.map((row) => <div className="ops-room-bar" key={row.parcel_room_id} role="group" tabIndex={0}
          aria-label={row.parcel_room_name + ': ' + (filter !== 'OVERDUE' ? number(row.pending) + ' awaiting collection, ' : '') + (filter !== 'PENDING' ? number(row.overdue) + ' overdue, ' : '') + number(row.visible_total) + ' total'}
          aria-describedby={activeRoom === row.parcel_room_id ? tooltipId : undefined}
          onPointerEnter={() => setActiveRoom(row.parcel_room_id)} onPointerLeave={(event) => { if (document.activeElement !== event.currentTarget) setActiveRoom(null); }}
          onFocus={() => setActiveRoom(row.parcel_room_id)} onBlur={(event) => { if (!event.currentTarget.matches(':hover')) setActiveRoom(null); }}
          onClick={(event) => event.currentTarget.focus()} onKeyDown={(event) => { if (event.key === 'Escape') setActiveRoom(null); }}>
          <span>{row.parcel_room_name}{row.is_active === false && <small>Inactive room</small>}</span><div className="ops-room-plot" style={{ '--total-position': row.visible_total / ceiling * 100 + '%' }}><div className="ops-stack">
            <span className="pending" style={{ width: row.pending / ceiling * 100 + '%' }}><span className="ops-segment-count" aria-hidden="true">{number(row.pending)}</span></span>
            <span className="overdue" style={{ width: row.overdue / ceiling * 100 + '%' }}><span className="ops-segment-count" aria-hidden="true">{number(row.overdue)}</span></span>
          </div><strong>{number(row.visible_total)}</strong></div>
          {activeRoom === row.parcel_room_id && <div className="ops-room-tooltip" id={tooltipId} role="tooltip"><strong>{row.parcel_room_name}</strong><dl>
            {filter !== 'OVERDUE' && <div><dt><i className="pending" />Awaiting Collection</dt><dd>{number(row.pending)}</dd></div>}
            {filter !== 'PENDING' && <div><dt><i className="overdue" />Overdue</dt><dd>{number(row.overdue)}</dd></div>}
            <div className="ops-room-tooltip-total"><dt>{filter === 'ALL' ? 'Uncollected' : 'Total shown'}</dt><dd>{number(row.visible_total)}</dd></div>
          </dl></div>}
        </div>)}
      </div>
      <div className="ops-room-axis" aria-hidden="true"><div>{ticks.map((tick, index) => <span key={tick} className={ticks.length > 5 && index % 2 && index !== ticks.length - 1 ? 'ops-minor-tick' : ''} style={{ left: tick / ceiling * 100 + '%' }}>{number(tick)}</span>)}<p>Number of Parcels</p></div></div>
    </div> : <p className="ops-empty">No assigned parcel rooms to show.</p>}
  </Panel>;
}
function IssueChart({ rows, range, onRange, busy, disabled }) {
  const [highlight, setHighlight] = useState('');
  const motion = useAdminDashboardMotion('status', JSON.stringify(rows));
  const total = rows.reduce((sum, row) => sum + Number(row.count), 0), selected = rows.find((row) => row.issue_type === highlight);
  let offset = 0;
  return <Panel title="Most reported issue issues" busy={busy} disabled={disabled}>
    <DateRange key={range.from + ':' + range.to} name="Issue" from={range.from} to={range.to} onApply={onRange} />
    {!total ? <p className="ops-empty">No issues reported for these dates.</p> : <div ref={motion} className="adm-status-content ops-issue-chart"><div className="adm-donut"><svg viewBox="0 0 168 168" role="img" aria-label={number(total) + ' issues by issue type'}>
      <circle cx="84" cy="84" r="62" fill="none" stroke="#edf1f8" strokeWidth="14" />
      <circle className="adm-donut-inner-ring" cx="84" cy="84" r="47" fill="none" stroke="#e2e5e9" strokeWidth="1.2" />
      {rows.map((row) => { const length = Number(row.count) / total * 100, start = offset; offset += length; return <circle key={row.issue_type} className="adm-status-arc" data-length={length} cx="84" cy="84" r="62" fill="none" stroke={ISSUE_COLORS[row.issue_type]} strokeWidth={highlight === row.issue_type ? 18 : 14} pathLength="100" strokeDasharray={length + ' 100'} strokeDashoffset={-start} transform="rotate(-90 84 84)"><title>{ISSUE_LABELS[row.issue_type] + ': ' + row.count}</title></circle>; })}
    </svg><div className="adm-donut-centre"><strong>{number(selected?.count ?? total)}</strong><small>{selected ? ISSUE_LABELS[selected.issue_type] : 'Issues reported'}</small></div></div>
      <div className="adm-status-key">{rows.map((row) => <button type="button" key={row.issue_type} aria-pressed={highlight === row.issue_type} onClick={() => setHighlight((value) => value === row.issue_type ? '' : row.issue_type)} onPointerEnter={() => setHighlight(row.issue_type)} onPointerLeave={() => setHighlight('')} onFocus={() => setHighlight(row.issue_type)} onBlur={() => setHighlight('')}><i style={{ background: ISSUE_COLORS[row.issue_type] }} /><span>{ISSUE_LABELS[row.issue_type]}<small>{(Number(row.count) / total * 100).toFixed(1)}%</small></span><b>{number(row.count)}</b></button>)}</div>
    </div>}
    <ChartData headings={['Issue', 'Issues']} rows={rows.map((row) => [ISSUE_LABELS[row.issue_type], number(row.count)])} />
  </Panel>;
}
function PeakChart({ data, onRange, onGroup, busy, disabled }) {
  const plotRef = useRef(null), [width, setWidth] = useState(640), [active, setActive] = useState(null);
  const motion = useAdminDashboardMotion('activity', JSON.stringify(data));
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    if (plotRef.current) observer.observe(plotRef.current);
    return () => observer.disconnect();
  }, []);
  const rows = data.buckets, max = Math.max(4, ...rows.flatMap((row) => [row.received, row.collected])), ceiling = Math.ceil(max / 4) * 4;
  const height = 250, left = 38, right = width - 20, bottom = height - 35;
  const points = (field) => rows.map((row, index) => [left + index / Math.max(1, rows.length - 1) * (right - left), bottom - row[field] / ceiling * (bottom - 16)]);
  const line = (series) => series.map(([x, y], index) => (index ? 'L' : 'M') + x + ',' + y).join(' ');
  const received = points('received'), collected = points('collected'), chosen = active === null ? null : rows[active];
  const peakReceived = peakBucket(rows, 'received'), peakCollected = peakBucket(rows, 'collected');
  return <Panel title="Peak registration & collection times" busy={busy} disabled={disabled} tools={<div className="ops-segmented" aria-label="Activity grouping">{[['hour', 'Hour of day'], ['weekday', 'Day of week']].map(([value, label]) => <button type="button" key={value} aria-pressed={data.group === value} onClick={() => { setActive(null); onGroup(value); }}>{label}</button>)}</div>}>
    <DateRange key={data.from + ':' + data.to} name="Activity" from={data.from} to={data.to} onApply={onRange} />
    <div className="ops-legend"><span><i className="received" />Registered</span><span><i className="collected" />Collected</span></div>
    <div ref={plotRef} className="adm-chart ops-peak-chart" tabIndex={0} aria-label="Registration and collection trend" onPointerMove={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setActive(Math.max(0, Math.min(rows.length - 1, Math.round((event.clientX - rect.left - left) / (right - left) * (rows.length - 1))))); }} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onKeyDown={(event) => { if (['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); setActive((value) => Math.max(0, Math.min(rows.length - 1, (value ?? 0) + (event.key === 'ArrowRight' ? 1 : -1)))); } }}>
      <svg ref={motion} viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label="Parcels registered and collected in the selected dates">
        {[0, 1, 2, 3, 4].map((tick) => <g key={tick}><line className="adm-gridline" x1={left} x2={right} y1={bottom - tick / 4 * (bottom - 16)} y2={bottom - tick / 4 * (bottom - 16)} /><text x={left - 8} y={bottom + 4 - tick / 4 * (bottom - 16)} textAnchor="end">{number(ceiling * tick / 4)}</text></g>)}
        <g className="adm-trend-lines"><path d={line(received)} stroke="#3260d7" strokeWidth="2.5" fill="none" /><path d={line(collected)} stroke="#21a87a" strokeWidth="2.5" fill="none" /></g>
        {rows.map((row, index) => index % Math.max(1, Math.ceil(rows.length / Math.max(3, Math.floor(width / 70)))) === 0 || index === rows.length - 1 ? <text key={row.index} x={received[index][0]} y={height - 9} textAnchor="middle">{row.label}</text> : null)}
        {chosen && <g><line x1={received[active][0]} x2={received[active][0]} y1="16" y2={bottom} stroke="#9aaaca" />{[received, collected].map((series, index) => <circle key={index} cx={series[active][0]} cy={series[active][1]} r="4" fill="#fff" stroke={index ? '#21a87a' : '#3260d7'} strokeWidth="2" />)}</g>}
      </svg>
      {chosen && <div className="adm-chart-tooltip" role="status"><strong>{chosen.label}</strong><span>Registered <b>{number(chosen.received)}</b></span><span>Collected <b>{number(chosen.collected)}</b></span></div>}
    </div>
    <div className="ops-peaks"><span>Peak registrations: <b>{peakReceived ? peakReceived.label + ' (' + number(peakReceived.received) + ')' : 'None recorded'}</b></span><span>Peak collections: <b>{peakCollected ? peakCollected.label + ' (' + number(peakCollected.collected) + ')' : 'None recorded'}</b></span></div>
    {data.collection_time_unknown > 0 && <p className="adm-footnote">{number(data.collection_time_unknown)} older collected parcels have no collection time and are not included in this chart.</p>}
    <ChartData headings={['Time', 'Registered', 'Collected']} rows={rows.map((row) => [row.label, number(row.received), number(row.collected)])} />
  </Panel>;
}
export function DisputeActions({ disputes, filter, onFilter, onChanged, busy, disabled, role = 'ADMIN' }) {
  const guard = role === 'GUARD';
  const [selected, setSelected] = useState(null);
  const [teamRevision, setTeamRevision] = useState(0);
  function handleDetailChanged() { setTeamRevision(value => value + 1); onChanged?.(); }
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const pagination = disputes.action_pagination || { page: 1, total: disputes.action_items.length, total_pages: 1 };
  const scrollerRef = useRef(null), endRef = useRef(null), requestRef = useRef(null);
  const [extra, setExtra] = useState({ source: disputes, items: [], pagination, loading: false, error: '' });
  const current = extra.source === disputes ? extra : { items: [], pagination, loading: false, error: '' };
  const rows = [...disputes.action_items, ...current.items];
  const hasMore = current.pagination.page < current.pagination.total_pages;
  useEffect(() => {
    setExtra({ source: disputes, items: [], pagination, loading: false, error: '' });
    scrollerRef.current?.scrollTo({ left: 0 });
    return () => { requestRef.current?.abort(); requestRef.current = null; };
  }, [disputes]);
  async function loadMore() {
    if (disabled || busy || !hasMore || requestRef.current) return;
    const controller = new AbortController(); requestRef.current = controller;
    setExtra((value) => ({ ...value, loading: true, error: '' }));
    try {
      const query = new URLSearchParams({ priority_filter: filter, priority_page: String(current.pagination.page + 1) });
      const data = await apiRequest((guard ? '/dashboard/guard?' : '/dashboard/admin/operations?') + query, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setExtra((value) => {
        const seen = new Set([...disputes.action_items, ...value.items].map((item) => item.dispute_id));
        return { source: disputes, items: [...value.items, ...data.disputes.action_items.filter((item) => !seen.has(item.dispute_id))], pagination: data.disputes.action_pagination, loading: false, error: '' };
      });
    } catch (error) {
      if (!controller.signal.aborted) setExtra((value) => ({ ...value, loading: false, error: error.message || 'Unable to load more cases.' }));
    } finally { if (requestRef.current === controller) requestRef.current = null; }
  }
  useEffect(() => {
    if (!hasMore || current.loading || current.error || disabled || busy || !endRef.current) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loadMore(); }, { root: scrollerRef.current, rootMargin: '0px 200px 0px 0px' });
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, [disputes, current.pagination.page, current.loading, current.error, disabled, busy]);
  function scroll(direction) {
    scrollerRef.current?.scrollBy({ left: direction * scrollerRef.current.clientWidth * .85, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  const reviewing = filter === 'MY_REVIEW';
  return <><Panel className="ops-dispute-actions" title={reviewing ? 'My Issues' : 'Priority issues'}
    description={reviewing ? 'Least recently updated first' : guard ? 'Oldest new cases first' : 'Oldest escalations first'} busy={busy} disabled={disabled}
    tools={<div className="ops-priority-tools"><JellyRadio ariaLabel="Priority issue filter" value={filter} onChange={onFilter} disabled={disabled}
      items={[{ value: 'MY_REVIEW', label: `My Issues (${number(disputes.my_review)})` },
        { value: guard ? 'OPEN' : 'ESCALATED', label: `${guard ? 'New' : 'Escalated'} (${number(guard ? disputes.open : disputes.escalated)})` }]} />
      <button type="button" className="adm-link" onClick={() => navigate('/issues')}>View all<ArrowRight size={14} /></button></div>}>
    {rows.length ? <div ref={scrollerRef} className="ops-dispute-cards" tabIndex={0} role="region" aria-label="Priority cases, scroll horizontally">{rows.map(dispute => <div key={dispute.dispute_id} className="ops-priority-case"><StaffIssueCard
      dispute={dispute} now={now} disabled={disabled} showLastUpdated
      onOpen={setSelected} /></div>)}
      {hasMore && <div ref={endRef} className="ops-priority-more">{current.error ? <><span role="alert">{current.error}</span><button type="button" className="adm-link" disabled={disabled} onClick={loadMore}>Try again</button></> : <Spinner label="Loading more cases..." />}</div>}
    </div> : <p className="ops-empty">{reviewing ? 'You are not handling any open issues.' : guard ? 'No new issues are awaiting pickup.' : 'No escalated issues are awaiting pickup.'}</p>}
    {rows.length > 0 && <div className="ops-priority-scroll-controls">
      <div><button type="button" className="adm-secondary" disabled={disabled} aria-label="Scroll priority issues left" title="Scroll left" onClick={() => scroll(-1)}><ChevronLeft size={16} /></button>
      <button type="button" className="adm-secondary" disabled={disabled} aria-label="Scroll priority issues right" title="Scroll right" onClick={() => scroll(1)}><ChevronRight size={16} /></button></div>
    </div>}
  </Panel>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={handleDetailChanged} />}
  </>;
}
function RecentParcels({ roomId, roomName }) {
  const [state, setState] = useState({ key: '', rows: [], loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const key = roomId || 'all';
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: '1', limit: '4', date_range: 'all', sort_by: 'created_at', sort_order: 'desc' });
    if (roomId) query.set('parcel_room_id', roomId);
    setState((current) => ({ ...current, key, loading: true, error: '' }));
    apiRequest('/parcels?' + query, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ key, rows: data.data || [], loading: false, error: '' });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ key, rows: [], loading: false, error: error.message || 'Unable to load recent parcels.' });
    });
    return () => controller.abort();
  }, [key, roomId, revision]);
  const loading = state.loading || state.key !== key;
  return <Panel className="ops-recent-parcels" title="Recent Parcels" description={`Latest registrations in ${roomName}`} busy={loading}
    tools={<button type="button" className="adm-link" onClick={() => navigate('/parcels')}>View all<ArrowRight size={14} /></button>}>
    {state.error && !loading ? <div className="ops-recent-error" role="alert"><span>{state.error}</span><button type="button" className="adm-link" onClick={() => setRevision((value) => value + 1)}>Try again</button></div>
      : state.rows.length ? <ul className="ops-recent-list" aria-label="Latest parcel records">{state.rows.map((parcel) => { const status = parcelStatus(parcel); const path = '/parcels?search=' + encodeURIComponent(parcel.tracking_number || ''); return <li key={parcel.parcel_id}><a href={path} onClick={(event) => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(path); } }}><span className="ops-recent-icon" style={courierBadgeStyle(parcel.courier)} aria-hidden="true">{courierCode(parcel.courier)}</span><span className="ops-recent-copy"><strong>{parcel.tracking_number || 'Tracking unavailable'}</strong><small>{parcel.unit?.full_unit_code || 'No unit'} · {parcel.courier?.courier_name || 'Courier unavailable'}</small></span><span className="ops-recent-meta"><em className={status.tone}>{status.label}</em><small>{parcelDate(parcel.created_at)}</small></span></a></li>; })}</ul>
      : !loading && <p className="ops-empty">No parcel records for this room yet.</p>}
  </Panel>;
}
function ImportantAlerts({ alerts }) {
  const overdue = Number(alerts.parcels_overdue_over_60_days) || 0;
  const disputes = Number(alerts.disputes_unresolved_over_7_days) || 0;
  const residents = Number(alerts.resident_pending_activation) || 0;
  const guards = Number(alerts.guard_pending_activation) || 0;
  const admins = Number(alerts.admin_pending_activation) || 0;
  const accounts = [[admins, 'admin'], [guards, 'guard'], [residents, 'resident']].filter(([count]) => count > 0);
  const disputeStatuses = ['OPEN', 'IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN'].map(status => [status, disputeStatusLabel(status)])
    .map(([status, label]) => ({ status, label, count: Number(alerts.disputes_unresolved_over_7_days_by_status?.[status]) || 0 })).filter(({ count }) => count > 0);
  const items = [
    { count: overdue, title: 'Overdue more than 60 days', detail: <><strong>{number(overdue)} {overdue === 1 ? 'parcel' : 'parcels'}</strong> still uncollected</>, icon: Clock3, key: 'parcels', path: '/parcels?status=OVERDUE&date_range=all' },
    { count: disputes, title: `${number(disputes)} ${disputes === 1 ? 'issue' : 'issues'} not closed after 7 days`, detail: disputeStatuses.length ? <span className="ops-attention-breakdown">{disputeStatuses.map(({ status, label, count }) => <span key={status}>{label}: <strong>{number(count)}</strong></span>)}</span> : 'Not yet closed', icon: MessageSquare, key: 'disputes', path: '/issues' },
    { count: admins + residents + guards, title: 'Accounts awaiting activation', detail: <span className="ops-attention-breakdown">{accounts.map(([count, role]) => <span key={role}><strong>{number(count)}</strong> {role}{count === 1 ? '' : 's'}</span>)}</span>, icon: User, key: 'accounts', path: '/accounts' },
  ].filter(item => item.count > 0);
  return <section className="ops-attention-strip" aria-labelledby="ops-attention-title">
    <header className="ops-attention-strip-heading"><h2 id="ops-attention-title">Attention needed</h2></header>
    {items.length ? <ul className="ops-alert-list" style={{ '--attention-count': items.length }}>{items.map(({ title, detail, icon: Icon, key, path }) => <li key={key}>
      <a className="ops-attention-item" href={path} onClick={(event) => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(path); } }}>
        <span className="ops-attention-icon"><Icon size={18} aria-hidden="true" /></span>
        <span className="ops-attention-copy"><strong>{title}</strong><span className="ops-attention-detail">{detail}</span></span>
        <ChevronRight className="ops-attention-arrow" size={16} aria-hidden="true" />
      </a>
    </li>)}</ul> : <div className="ops-attention-clear"><CheckCheck size={18} aria-hidden="true" /><span>Everything is up to date.</span></div>}
  </section>;
}
export function AdminDashboardView({ onReport, toast, analytics = false }) {
  const today = malaysiaToday(), initialFrom = shiftDashboardDate(today, -6);
  const [filters, setFilters] = useState({ summary_room_id: '', priority_filter: 'MY_REVIEW', priority_page: 1, dispute_from: today.slice(0,8) + '01', dispute_to: today, trend_from: initialFrom, trend_to: today, trend_group: 'hour' });
  const [state, setState] = useState({ key: '', data: null, loading: true, error: '', applied: null, revision: null }), [rooms, setRooms] = useState([]), [revision, setRevision] = useState(0);
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '')).toString();
  const requestKey = query + ':' + revision;
  useEffect(() => {
    const controller = new AbortController(); setState((current) => ({ ...current, key: requestKey, loading: true, error: '' }));
    apiRequest('/dashboard/admin/operations?' + query, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setRooms(data.rooms); setState({ key: requestKey, data, loading: false, error: '', applied: filters, revision });
    }).catch((error) => { if (!controller.signal.aborted) setState((current) => ({ ...current, key: requestKey, loading: false, error: error.message || 'Unable to load dashboard data.' })); });
    return () => controller.abort();
  }, [query, revision]);
  useEffect(() => {
    const timer = setInterval(() => { if (malaysiaToday() !== today) setRevision((value) => value + 1); }, 60000);
    return () => clearInterval(timer);
  }, [today]);
  function change(key, value) { setFilters((current) => ({ ...current, [key]: value })); }
  const data = state.data, loading = state.loading || state.key !== requestKey, summary = data?.parcel_summary;
  const selectedRoomName = filters.summary_room_id === 'unassigned' ? 'Not Assigned' : rooms.find((room) => room.id === filters.summary_room_id)?.name || 'all rooms';
  const pending = dashboardPendingSections(filters, state.applied, state.revision !== revision);
  const busy = (section) => loading && pending[section];
  const disabled = (section) => pending[section] && (loading || !!state.error);
  return <div className="adm-dashboard adm-operations">
    <main className="adm-content">
      {!analytics && <DashboardGreeting />}
      {toast && <p className="adm-feedback" role="status">{toast}</p>}
      {analytics && <div className="ops-page-actions"><button type="button" className="adm-secondary ops-report-action" aria-label="Export report" onClick={onReport}><FileOutput size={16} />Export Report</button></div>}
      {loading && !data && <div className="ops-loading" role="status"><Spinner label="Loading dashboard..." /></div>}
      {state.error && !loading && <div className="adm-state" role="alert"><p>{state.error}</p><button type="button" className="adm-secondary" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={14} />Retry</button><button type="button" className="adm-secondary" onClick={() => { setFilters({ summary_room_id: '', priority_filter: 'MY_REVIEW', priority_page: 1, dispute_from: today.slice(0,8) + '01', dispute_to: today, trend_from: initialFrom, trend_to: today, trend_group: 'hour' }); setRevision((value) => value + 1); }}>Reset filters</button></div>}
      {data && <div className="ops-content" data-loading={loading}>
        {analytics ? <>
          <IssueChart busy={busy('disputes')} disabled={disabled('disputes')} rows={data.disputes.issue_types} range={data.disputes.issue_range} onRange={({ from, to }) => setFilters((current) => ({ ...current, dispute_from: from, dispute_to: to }))} />
          <PeakChart busy={busy('peak')} disabled={disabled('peak')} data={data.peak_activity} onRange={({ from, to }) => setFilters((current) => ({ ...current, trend_from: from, trend_to: to }))} onGroup={(group) => change('trend_group', group)} />
        </> : <>
        <ImportantAlerts alerts={data.important_alerts} />
        <ParcelSummary summary={summary} rooms={rooms} roomId={state.applied?.summary_room_id ?? filters.summary_room_id} day={data.today} onRoomChange={(value) => change('summary_room_id', value)} busy={busy('summary')} />
        <div className="ops-room-priorities"><RoomChart rows={data.uncollected_by_room} /><RecentParcels roomId={filters.summary_room_id} roomName={selectedRoomName} /></div>
        <DisputeActions disputes={data.disputes} filter={state.applied?.priority_filter || 'MY_REVIEW'} busy={busy('priority')} disabled={disabled('priority')}
          onChanged={() => setRevision(value => value + 1)}
          onFilter={(value) => setFilters((current) => ({ ...current, priority_filter: value, priority_page: 1 }))} />
        </>}
      </div>}
    </main>
  </div>;
}
