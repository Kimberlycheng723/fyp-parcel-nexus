import { RequestError } from '../common/RequestError.jsx';
import { LoadingSkeleton } from '../common/Spinner.jsx';
import { ArrowRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiRequest } from '../../services/api.js';
import { navigate } from '../../utils/navigation.js';
import { useAdminDashboardMotion, useDashboardCount, useMetricSpotlight } from '../../hooks/useAdminDashboardMotion.js';
import { DashboardGreeting } from './DashboardStatus.jsx';
import { Handler } from '../issues/StaffIssueCard.jsx';
import { StaffDisputeDetailModal } from '../issues/StaffDisputeDetailModal.jsx';
import JellyRadio from '../common/JellyRadio.jsx';
import { disputeIssueLabel, disputeStatusLabel, formatMalaysiaDate } from '../../utils/disputes.js';
import { dashboardParcelLink } from '../../utils/parcelListFilters.js';
import { issueOpenAge } from '../../utils/adminDisputes.js';
import { AnalyticsPanel } from './AnalyticsCharts.jsx';
import { DashboardAnalyticsToolbar, DashboardIssueTypes, DashboardParcelVolume, DashboardRoomDropdown, MAX_DASHBOARD_ROOM_TABS, useDashboardAnalytics } from './DashboardAnalytics.jsx';
import { IssueEmptyArt } from '../issues/IssueEmptyArt.jsx';

function DashboardIssuesEmpty({ title, description }) {
  return <div className="ops-chart-placeholder ops-unresolved-empty illustrated-empty-state">
    <IssueEmptyArt />
    <strong className="illustrated-empty-title">{title}</strong>
    <p className="illustrated-empty-description">{description}</p>
  </div>;
}

const number = (value) => (Number(value) || 0).toLocaleString('en-MY');
export function OverviewRoomFilter({ value, rooms, onChange }) {
  const ref = useRef(null);
  const roomKey = JSON.stringify([rooms.map(({ name, is_active }) => [name, is_active]), value === 'unassigned']);
  const [needsDropdown, setNeedsDropdown] = useState(false);
  const requiredWidth = useRef(0);
  useLayoutEffect(() => {
    requiredWidth.current = 0;
    setNeedsDropdown(false);
  }, [roomKey]);
  useLayoutEffect(() => {
    if (rooms.length > MAX_DASHBOARD_ROOM_TABS) return;
    const mobile = matchMedia('(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)');
    const filter = ref.current;
    const toolbar = filter.closest('.guard-dashboard-toolbar');
    let active = true;
    function measure() {
      if (!active) return;
      if (!mobile.matches) { setNeedsDropdown(false); return; }
      const tabs = filter.querySelector('.dashboard-room-tabs');
      if (tabs) {
        if (tabs.scrollWidth > tabs.clientWidth + 1) {
          requiredWidth.current = tabs.scrollWidth;
          setNeedsDropdown(true);
        }
      } else if (!requiredWidth.current || toolbar.clientWidth + 1 >= requiredWidth.current) {
        setNeedsDropdown(false);
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    mobile.addEventListener('change', measure);
    document.fonts?.ready.then(measure);
    measure();
    return () => { active = false; observer.disconnect(); mobile.removeEventListener('change', measure); };
  }, [roomKey, rooms.length, needsDropdown]);
  const compact = rooms.length <= MAX_DASHBOARD_ROOM_TABS && !needsDropdown;
  return <div ref={ref} className="ops-overview-filter">
    {compact ? <JellyRadio className="ops-room-options dashboard-room-tabs" ariaLabel="Parcel room selection" value={value} onChange={onChange}
      items={[{ value: '', label: 'All Rooms' }, ...rooms.map(room => ({ value: room.id, label: room.name + (room.is_active ? '' : ' (inactive)') })),
        ...(value === 'unassigned' ? [{ value: 'unassigned', label: 'Not Assigned' }] : [])]} />
      : <DashboardRoomDropdown id="overview-room" rooms={rooms} value={value} onChange={onChange} includeUnassigned />}
  </div>;
}
function Metric({ label, value, detail, detailSuffix, tone = '', href, className = '', spotlight = true, illustrated = true, labelFirst = false, disabled = false }) {
  const valueRef = useDashboardCount(value), spotlightRef = useMetricSpotlight(spotlight);
  const detailText = [detail, detailSuffix].filter(Boolean).join(' ');
  return <a href={href} aria-disabled={disabled || undefined} tabIndex={disabled ? -1 : undefined} onClick={event => { if (disabled) { event.preventDefault(); return; } if (href.startsWith('/') && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(href); } }} ref={spotlightRef} className={`adm-metric ops-metric ${tone} ${className}`} aria-label={label} aria-description={detailText ? number(value) + '. ' + detailText : number(value)}>
    {illustrated && <span className="ops-metric-illustration" aria-hidden="true"><span className="ops-metric-artwork" /></span>}
    <div className="ops-metric-copy">
      {labelFirst && <span>{label}</span>}
      <strong aria-label={number(value)}><span ref={valueRef} className="adm-number-current" aria-hidden="true">{number(value)}</span></strong>
      {!labelFirst && <span>{label}</span>}
      {detail && <small>{detailSuffix ? <><span className="ops-alert-phrase">{detail}</span>{' '}<span className="ops-alert-phrase">{detailSuffix}</span></> : detail}</small>}
    </div>
  </a>;
}
export function ParcelSummary({ summary, roomId, day, busy = false, disabled = busy }) {
  const appearance = { spotlight: false, illustrated: false, labelFirst: true, disabled };
  return <div className="adm-metrics ops-parcel-metrics" aria-busy={busy}>
      <Metric label="Registered Today" value={summary.received_today} href={dashboardParcelLink('registered', roomId, day)} {...appearance} />
      <Metric label="Collected Today" value={summary.collected_today} href={dashboardParcelLink('collected', roomId, day)} {...appearance} />
      <Metric label="Awaiting Collection" value={summary.awaiting_collection} href={dashboardParcelLink('awaiting', roomId, day)} {...appearance} />
      <Metric label="Overdue" value={summary.overdue} href={dashboardParcelLink('overdue', roomId, day)} {...appearance} />
  </div>;
}
function AdminDashboardMetrics({ summary, disputes, roomId, busy }) {
  const appearance = { spotlight: false, illustrated: false, labelFirst: true, disabled: busy };
  return <div className="adm-metrics ops-parcel-metrics" aria-busy={busy}>
    <Metric label="Total Parcels Awaiting Collection" value={summary.awaiting_collection} href={dashboardParcelLink('awaiting', roomId)} {...appearance} />
    <Metric label="Parcels Overdue" value={summary.overdue} detail={summary.overdue_over_60_days > 0 ? `${number(summary.overdue_over_60_days)} overdue for` : undefined} detailSuffix={summary.overdue_over_60_days > 0 ? 'more than 60 days' : undefined} href={dashboardParcelLink('overdue', roomId)} {...appearance} />
    <Metric label="Unresolved Issues" value={disputes.unresolved_total} detail={disputes.unresolved_over_7_days > 0 ? `${number(disputes.unresolved_over_7_days)} open for more than 7 days` : undefined}
      href="#dashboard-unresolved-issues" className="ops-metric-wide" {...appearance} />
  </div>;
}
export function GuardIssues({ disputes, filter, roomId, onFilter, onChanged, busy, disabled }) {
  const [selected, setSelected] = useState(null);
  const pagination = disputes.action_pagination || { page: 1, total_pages: 1 };
  const requestRef = useRef(null);
  const loadBoundary = useRef(null);
  const [extra, setExtra] = useState(null);
  const current = extra?.source === disputes ? extra : { items: [], pagination, loading: false, error: '' };
  const rows = [...disputes.action_items, ...current.items];
  const hasMore = current.pagination.page < current.pagination.total_pages;
  useEffect(() => () => { requestRef.current?.abort(); requestRef.current = null; }, [disputes]);

  async function loadMore() {
    if (disabled || busy || !hasMore || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setExtra({ ...current, source: disputes, loading: true, error: '' });
    try {
      const query = new URLSearchParams({ summary_room_id: roomId, priority_filter: filter, priority_page: String(current.pagination.page + 1) });
      const data = await apiRequest('/dashboard/guard?' + query, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const seen = new Set(rows.map(item => item.dispute_id));
      setExtra({ source: disputes, items: [...current.items, ...data.disputes.action_items.filter(item => !seen.has(item.dispute_id))],
        pagination: data.disputes.action_pagination, loading: false, error: '' });
    } catch (error) {
      if (!controller.signal.aborted) setExtra({ ...current, source: disputes, loading: false, error: error.message || 'Unable to load more issues.' });
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  useLayoutEffect(() => {
    if (loadBoundary.current) loadBoundary.current.parentElement.scrollTop = 0;
  }, [filter, roomId]);

  useEffect(() => {
    const boundary = loadBoundary.current;
    if (!boundary || !hasMore || busy || disabled || current.loading || current.error) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void loadMore();
    }, { root: boundary.parentElement });
    observer.observe(boundary);
    return () => observer.disconnect();
  });

  const title = filter === 'MY_REVIEW' ? 'My Issues' : 'New Issues';
  return <>
    <AnalyticsPanel title={title} className="ops-unresolved-panel guard-issues-panel" busy={busy}
      tools={<>
        <button type="button" className="adm-link" onClick={() => navigate('/issues')}>View all issues<ArrowRight size={14} aria-hidden="true" /></button>
        <JellyRadio ariaLabel="Priority issue filter" value={filter} onChange={onFilter} disabled={disabled}
          items={[{ value: 'MY_REVIEW', label: `My Issues (${number(disputes.my_review)})` }, { value: 'OPEN', label: `New (${number(disputes.open)})` }]} />
      </>}>
      {rows.length ? <DashboardIssueTable rows={rows} title={title} busy={busy} disabled={disabled} focusableScroll onOpen={setSelected}
        loadBoundary={hasMore ? loadBoundary : undefined} loadingMore={current.loading} />
        : filter === 'MY_REVIEW'
          ? <DashboardIssuesEmpty title="No assigned issues" description="You are not handling any open issues." />
          : <DashboardIssuesEmpty title="No new issues" description="New issues from residents will appear here." />}
      {current.error && <div className="guard-issues-more">
        <p className="ops-error" role="alert">{current.error}</p>
        <button type="button" className="adm-secondary" disabled={disabled || busy} onClick={loadMore}>Try Again</button>
      </div>}
    </AnalyticsPanel>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={onChanged} />}
  </>;
}
function DashboardIssueTable({ rows, title, busy, disabled = busy, now = Date.now(), oldestFirst = false, focusableScroll = false, tableRef, onOpen, loadBoundary, loadingMore = false }) {
  const scrollRef = useRef(null);
  useLayoutEffect(() => {
    if (!focusableScroll) return;
    const scroll = scrollRef.current;
    const update = () => {
      scroll.toggleAttribute('data-more-rows-below', scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 2);
    };
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    observer.observe(scroll.querySelector('table'));
    scroll.addEventListener('scroll', update, { passive: true });
    update();
    return () => { observer.disconnect(); scroll.removeEventListener('scroll', update); };
  }, [focusableScroll]);
  return <div ref={scrollRef} className="ops-unresolved-table-scroll" tabIndex={focusableScroll ? 0 : undefined}
    role={focusableScroll ? 'region' : undefined} aria-label={focusableScroll ? title + ' table' : undefined}>
      <table ref={tableRef} className="system-compact-table ops-unresolved-table" aria-label={title} aria-busy={busy || loadingMore}>
        {busy && <caption className="sr-only" role="status">Loading unresolved issues...</caption>}
        <thead><tr>
          <th scope="col">Issue category</th>
          <th scope="col">Unit number</th>
          <th scope="col" className="ops-unresolved-duration" aria-sort={oldestFirst ? "descending" : undefined}>
            <span>Open for</span>
          </th>
          <th scope="col">Status</th>
          <th scope="col">Handler</th>
        </tr></thead>
        <tbody>{rows.map(issue => {
          const age = issueOpenAge(issue, now);
          return <tr key={issue.dispute_id} onClick={() => { if (!disabled) onOpen(issue.dispute_id); }}>
            <th scope="row"><button type="button" disabled={disabled} className="ops-unresolved-identity" data-dispute-id={issue.dispute_id}>
              <span className="table-ellipsis" title={disputeIssueLabel(issue.issue_type)}>{disputeIssueLabel(issue.issue_type)}</span>
            </button></th>
            <td>{issue.unit_reference || issue.parcel?.unit_full_code || '\u2014'}</td>
            <td className="ops-unresolved-duration"><span className="ops-unresolved-age">
              {age ? <time dateTime={age.dateTime}>{age.label}</time> : '\u2014'}
              {age?.overdue && <span className="ops-unresolved-overdue" role="img" aria-label="Open for more than 7 days" title="Open for more than 7 days" />}
            </span></td>
            <td><span className={`ops-unresolved-status status-${issue.status.toLowerCase()}`}>{disputeStatusLabel(issue.status)}</span></td>
            <td><Handler dispute={issue} /></td>
          </tr>;
        })}</tbody>
      </table>
      {loadBoundary && <div ref={loadBoundary} className="guard-issues-load-boundary" aria-hidden="true" />}
      {focusableScroll && <div className="guard-issues-scroll-fade" aria-hidden="true" />}
    </div>;
}

function UnresolvedIssues({ disputes, asOf, onChanged, busy }) {
  const [selected, setSelected] = useState(null);
  const tableRef = useAdminDashboardMotion('table', disputes);
  const rows = disputes?.action_items || [];
  const title = 'Top 5 Longest Unresolved Issues';
  return <>
    <AnalyticsPanel id="dashboard-unresolved-issues" title={title} className="ops-unresolved-panel"
      tools={<button type="button" className="adm-link" onClick={() => navigate('/issues')}>View all issues<ArrowRight size={14} aria-hidden="true" /></button>}>
      {rows.length || busy ? <DashboardIssueTable rows={rows} title={title} busy={busy}
        now={Date.parse(asOf) || Date.now()} oldestFirst tableRef={tableRef} onOpen={setSelected} />
        : disputes ? <DashboardIssuesEmpty title="No unresolved issues" description="Issues that need attention will appear here." />
          : <p className="ops-chart-placeholder">The issue queue is unavailable.</p>}
    </AnalyticsPanel>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={onChanged} />}
  </>;
}

export function AdminDashboardView() {
  const dashboardRef = useRef(null);
  useLayoutEffect(() => {
    const dashboard = dashboardRef.current, content = dashboard.querySelector('.adm-content');
    const grid = dashboard.querySelector('.ops-dashboard-grid');
    // Fit to one screen only when the window is tall enough for every panel; shorter windows scroll instead.
    const desktop = window.matchMedia('(min-width: 1024px)');
    const fitViewport = window.matchMedia('(min-height: 880px)');
    let frame, disposed = false;
    function measure() {
      if (disposed) return;
      if (!desktop.matches) {
        delete dashboard.dataset.fitViewport;
        dashboard.style.removeProperty('--ops-grid-height');
        return;
      }
      dashboard.toggleAttribute('data-fit-viewport', fitViewport.matches);
      // Use the actual header position so font loading, sidebar changes and errors are included.
      let top = 0;
      for (let element = grid; element; element = element.offsetParent) top += element.offsetTop;
      const height = Math.max(280, Math.floor(window.innerHeight - top - 16)) + 'px';
      if (dashboard.style.getPropertyValue('--ops-grid-height') !== height) dashboard.style.setProperty('--ops-grid-height', height);
    }
    function schedule() { if (!disposed) { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); } }
    const observer = new ResizeObserver(schedule);
    observer.observe(content);
    observer.observe(dashboard.closest('.workspace').querySelector('.workspace-topbar'));
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    desktop.addEventListener('change', schedule);
    fitViewport.addEventListener('change', schedule);
    document.fonts.ready.then(schedule);
    measure();
    return () => {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      desktop.removeEventListener('change', schedule);
      fitViewport.removeEventListener('change', schedule);
    };
  }, []);
  const [roomId, setRoomId] = useState('');
  const [trendGroup, setTrendGroup] = useState('day');
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ data: null, error: '', key: '' });
  const analytics = useDashboardAnalytics(roomId, revision);
  const key = roomId + ':' + revision;
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ priority_filter: 'UNRESOLVED' });
    if (roomId) { query.set('summary_room_id', roomId); query.set('dispute_room_id', roomId); }
    apiRequest('/dashboard/admin/operations?' + query, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, error: '', key, roomId });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ data: null, error: error.message || 'Unable to load dashboard data.', key });
    });
    return () => controller.abort();
  }, [key, roomId]);

  const busy = state.key !== key, data = state.data;
  const error = (!busy && state.error) || analytics.error;
  const rooms = data?.rooms || analytics.data?.rooms || [];
  const refresh = () => setRevision(value => value + 1);
  const lastUpdated = data?.as_of || analytics.data?.as_of;
  return <div ref={dashboardRef} className="adm-dashboard adm-operations ops-consolidated">
    <div className="adm-content analytics-page">
      <div className="ops-dashboard-header">
        <DashboardGreeting trailing={<span className="dashboard-malaysia-clock">Last updated: {lastUpdated
          ? <time dateTime={lastUpdated}>{formatMalaysiaDate(lastUpdated, { hour: '2-digit', minute: '2-digit' })}</time>
          : '\u2014'}</span>} />
        <DashboardAnalyticsToolbar analytics={analytics} rooms={rooms} roomId={roomId} onRoomChange={setRoomId} trendGroup={trendGroup} operationsReady={!busy && Boolean(data)} />
      </div>
      {error && <RequestError message={error} onRetry={refresh} />}
      <div className="ops-dashboard-grid">
        <section className="ops-dashboard-summary" aria-label="Dashboard totals">
          {data?.parcel_summary && data?.disputes
            ? <AdminDashboardMetrics summary={data.parcel_summary} disputes={data.disputes} roomId={state.roomId} busy={busy} />
            : busy ? <div className="ops-chart-placeholder"><LoadingSkeleton label="Loading dashboard totals" variant="rows" /></div>
              : <p className="ops-chart-placeholder">Dashboard totals are unavailable.</p>}
        </section>
        <DashboardParcelVolume analytics={analytics} group={trendGroup} onGroupChange={setTrendGroup} />
        <DashboardIssueTypes analytics={analytics} />
        <UnresolvedIssues disputes={data?.disputes} asOf={data?.as_of} busy={busy} onChanged={refresh} />
      </div>
    </div>
  </div>;
}
