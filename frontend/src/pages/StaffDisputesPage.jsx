import { ArrowDown, ArrowDownUp, ArrowUp, ChevronRight, Columns3, Download, Filter, List, MessageSquare, Plus, Search, Users, X } from 'lucide-react';
import { RequestError } from '../components/common/RequestError.jsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ProtectedLayout } from '../components/layout/ProtectedLayout.jsx';
import { Handler, IssueOpenAge, IssueActivity, StaffIssueCard } from '../components/issues/StaffIssueCard.jsx';
import { StaffDisputeDetailModal } from '../components/issues/StaffDisputeDetailModal.jsx';
import { IssueStaffFilterOption } from '../components/issues/IssueStaffFilterOption.jsx';
import { Spinner, LoadingSkeleton } from '../components/common/Spinner.jsx';
import { ParcelFilterDropdown } from '../components/common/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilterLayout, useMobileFilters } from '../components/common/MobileFilters.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { useListSessionState } from '../hooks/useListSessionState.js';
import { useAdminDisputeQueue } from '../hooks/useAdminDisputeQueue.js';
import { useIssueSelection } from '../hooks/useIssueSelection.js';
import { ADMIN_DISPUTE_STAGES, adminIssueCardTitle, issueOpenAge } from '../utils/adminDisputes.js';
import { DISPUTE_ISSUE_TYPES, disputeIssueLabel, formatMalaysiaDate } from '../utils/disputes.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { getQueryParam, navigate } from '../utils/navigation.js';
import { getDisputes, getIssueCollaborationStaff } from '../services/api.js';
import { issuesCsv, loadIssueExport } from '../utils/issueExport.js';
import { csvExportFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';

const VIEWS = [{ value: 'board', label: 'Board', icon: Columns3 }, { value: 'list', label: 'List', icon: List }];
const ISSUE_SORT_OPTIONS = [{ value: 'LATEST_ACTIVITY', label: 'Latest Activity' }, { value: 'OLDEST_ACTIVITY', label: 'Oldest Activity' }, { value: 'NEWEST', label: 'Newest Reported' }, { value: 'OLDEST', label: 'Oldest Reported' }];
const count = value => (Number(value) || 0).toLocaleString('en-MY');
const OPEN_OVER_WEEK = 'OPEN_OVER_WEEK';
const openOverWeekLabel = 'Open Over 7 Days';
const hasOpenOverWeekFilter = () => getQueryParam('open_over_week') === 'true';

function IssueBoard({ children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const board = ref.current;
    const sync = () => {
      board.toggleAttribute('data-columns-scrollable', board.getBoundingClientRect().bottom <= window.innerHeight + 1);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(board);
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  useLayoutEffect(() => {
    const board = ref.current;
    const stacks = Array.from(board.querySelectorAll('.admin-dispute-column-body'), body => ({
      body, cards: Array.from(body.querySelectorAll(':scope > .admin-issue-card')).slice(0, 5)
    })).filter(({ cards }) => cards.length === 5);
    if (!stacks.length) {
      board.style.removeProperty('--issue-column-card-limit');
      return;
    }

    function fitFiveCards() {
      const height = Math.max(...stacks.map(({ body, cards }) => {
        const style = getComputedStyle(body);
        const span = cards[4].getBoundingClientRect().bottom - cards[0].getBoundingClientRect().top;
        return span + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      }));
      board.style.setProperty('--issue-column-card-limit', `${Math.ceil(height)}px`);
    }
    fitFiveCards();
    const observer = new ResizeObserver(fitFiveCards);
    stacks.forEach(({ cards }) => cards.forEach(card => observer.observe(card)));
    return () => observer.disconnect();
  }, [children]);
  return <div ref={ref} className="admin-dispute-board-scroll" role="region" aria-label="Issue lifecycle board" tabIndex={0}>
    <div className="admin-dispute-board" style={{ '--dispute-columns': ADMIN_DISPUTE_STAGES.length }}>{children}</div>
  </div>;
}
const assignmentChoices = [
  { value: '', label: 'All' },
  { value: 'MINE', label: 'Assigned to Me' },
  { value: 'UNREAD_MENTIONS', label: 'Unread Mentions' },
  { value: 'UNASSIGNED', label: 'Unassigned' }
];
function MoreCases({ stage, group, queue }) {
  if (!group || group.pagination.page >= group.pagination.total_pages) return null;
  return <div className="admin-case-more">{queue.moreErrors[stage.status] && <p role="alert">{queue.moreErrors[stage.status]}</p>}
    <button type="button" disabled={queue.moving || queue.loading || queue.more[stage.status]} aria-busy={Boolean(queue.more[stage.status])} onClick={() => queue.loadMore(stage.status)}>
      <ChevronRight size={14} /> {queue.moreErrors[stage.status] ? 'Try Again' : 'Load More'} {stage.label.toLowerCase()}
    </button><span>{count(group.items.length)} of {count(group.pagination.total)}</span>
  </div>;
}
function MobileIssueBoard({ stages, queue, now, onOpen }) {
  const [selection, setSelection] = useState('');
  const active = stages.find(stage => stage.status === selection) || stages[0];
  const tabsRef = useRef(null);
  useLayoutEffect(() => {
    const strip = tabsRef.current;
    const tab = strip.querySelector('[aria-selected="true"]').getBoundingClientRect();
    const frame = strip.getBoundingClientRect();
    strip.scrollLeft += Math.min(tab.left - frame.left, 0) + Math.max(tab.right - frame.right, 0);
  }, [active.status]);
  function handleKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? stages.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + stages.length) % stages.length;
    setSelection(stages[next].status);
    tabsRef.current.children[next].focus({ preventScroll: true });
  }
  return <div className="admin-dispute-mobile-board">
    <div ref={tabsRef} className="admin-dispute-status-tabs" role="tablist" aria-label="Issue status">
      {stages.map((stage, index) => <button key={stage.status} id={`mobile-issue-status-${stage.status}`}
        type="button" role="tab" aria-selected={stage === active} aria-controls="mobile-issue-status-panel"
        tabIndex={stage === active ? 0 : -1} onClick={() => setSelection(stage.status)} onKeyDown={event => handleKey(event, index)}>
        {stage.label}<span>{count(queue.groups[stage.status]?.pagination.total)}</span>
      </button>)}
    </div>
    <div id="mobile-issue-status-panel" role="tabpanel" aria-labelledby={`mobile-issue-status-${active.status}`}>
      <IssueBoard>
        <BoardColumn key={active.status} stage={active} group={queue.groups[active.status]} queue={queue} now={now} onOpen={onOpen} showHeader={false} />
      </IssueBoard>
    </div>
  </div>;
}

function BoardColumn({ stage, group, queue, now, onOpen, showHeader = true }) {
  const items = group?.items;
  return <section aria-label={stage.label} className={`admin-dispute-column tone-${stage.tone}`}>
    {showHeader && <header><h2>{stage.label}</h2><span className="issue-group-count">{count(group?.pagination.total)}</span></header>}
    <div className="admin-dispute-column-body" role="region" aria-label={`${stage.label} issue cards`} tabIndex={items?.length ? 0 : undefined}
      onScroll={({ currentTarget }) => currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollTop > 0)}>
      {group?.items.length ? group.items.map(dispute => <StaffIssueCard key={dispute.dispute_id} dispute={dispute} onOpen={onOpen}
        now={now} showUnassignedLabel disabled={queue.moving || queue.loading} />) : <p className="admin-dispute-empty-column">No {stage.label.toLowerCase()} issues.</p>}
      <MoreCases stage={stage} group={group} queue={queue} />
    </div>
  </section>;
}

function DisputeList({ stages, queue, onOpen, now, sort, sortColumn, onSort }) {
  const [closed, setClosed] = useState({});
  function openRow(event, dispute) {
    if (queue.moving || queue.loading) return;
    const control = event.target.closest('button, a, input, select, textarea, [tabindex]');
    if (control && event.currentTarget.contains(control)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
    event.currentTarget.querySelector('.admin-list-case button')?.focus({ preventScroll: true });
    onOpen(dispute.dispute_id);
  }
  const dateOrder = sort === 'NEWEST' ? 'descending' : sort === 'OLDEST' ? 'ascending' : 'none';
  const reportedOrder = sortColumn === 'reported' ? dateOrder : 'none';
  const ageOrder = sortColumn !== 'age' || dateOrder === 'none' ? 'none' : dateOrder === 'ascending' ? 'descending' : 'ascending';
  const ReportedSortIcon = reportedOrder === 'none' ? ArrowDownUp : reportedOrder === 'ascending' ? ArrowUp : ArrowDown;
  const AgeSortIcon = ageOrder === 'none' ? ArrowDownUp : ageOrder === 'ascending' ? ArrowUp : ArrowDown;
  return <div className="admin-dispute-list compact-table-frame"><div className="admin-dispute-table-scroll" tabIndex={0} role="region" aria-label="Issue records"><table className="system-compact-table">
          <colgroup><col className="admin-case-col-title" /><col className="admin-case-col-room" /><col className="admin-case-col-unit" /><col className="admin-case-col-date" /><col className="admin-case-col-open-age" /><col className="admin-case-col-handler" /><col className="admin-case-col-activity" /><col className="admin-case-col-action" /></colgroup>
          <thead><tr>
            <th scope="col">Issue category</th>
            <th scope="col">Parcel room</th>
            <th scope="col">Unit</th>
            <th scope="col" aria-sort={reportedOrder}><button type="button" className="admin-list-sort" aria-label="Sort by reported date" title={reportedOrder === 'descending' ? 'Oldest reports first' : 'Newest reports first'} disabled={queue.moving} onClick={() => onSort(reportedOrder === 'descending' ? 'OLDEST' : 'NEWEST')}>Reported<ReportedSortIcon size={12} aria-hidden="true" /></button></th>
            <th scope="col" aria-sort={ageOrder}><button type="button" className="admin-list-sort" aria-label="Sort by time open" title={ageOrder === 'descending' ? 'Shortest time open first' : 'Longest time open first'} disabled={queue.moving} onClick={() => onSort(ageOrder === 'descending' ? 'NEWEST' : 'OLDEST', 'age')}>Open for<AgeSortIcon size={12} aria-hidden="true" /></button></th>
            <th scope="col">Handlers</th>
            <th scope="col">Messages</th>
            <th scope="col"><span className="sr-only">Open issue</span></th>
          </tr></thead>
          {stages.map(stage => {
            const group = queue.groups[stage.status], items = group?.items || [], collapsed = !!closed[stage.status];
            const hasMore = group && group.pagination.page < group.pagination.total_pages;
            return <tbody className={`admin-dispute-list-group tone-${stage.tone}`} key={stage.status} id={`dispute-list-${stage.status}`} aria-labelledby={`dispute-list-toggle-${stage.status}`}>
              <tr className="admin-list-group-row"><th scope="rowgroup" colSpan={8}>
                <button type="button" id={`dispute-list-toggle-${stage.status}`} className="admin-dispute-group-toggle" aria-expanded={!collapsed}
                  onClick={() => setClosed(current => ({ ...current, [stage.status]: !current[stage.status] }))}>
                  <ChevronRight size={15} className={collapsed ? '' : 'is-open'} /><strong>{stage.label}</strong><span className="issue-group-count">{count(group?.pagination.total)}</span>
                </button>
              </th></tr>
              {!collapsed && <>{items.map(dispute => {
            const title = adminIssueCardTitle(dispute), age = issueOpenAge(dispute, now, { includeClosed: true });
            const room = dispute.parcel?.parcel_room_name?.trim() ? parcelRoomLabel(dispute.parcel) : '';
            return <tr key={dispute.dispute_id} className={`admin-list-issue-row${age?.overdue ? ' is-overdue' : ''}`} aria-disabled={queue.moving || queue.loading || undefined} onClick={event => openRow(event, dispute)}>
              <td className="admin-list-case"><button type="button" data-dispute-id={dispute.dispute_id} disabled={queue.moving || queue.loading} onClick={() => onOpen(dispute.dispute_id)} aria-label={`Open issue ${dispute.dispute_reference}`}><strong title={title}>{title}</strong></button></td>
              <td><span className={`admin-list-room${room ? '' : ' is-empty'}`} title={room || undefined}>{room || '\u2014'}</span></td>
              <td><span className="admin-list-unit table-ellipsis" title={dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code}>{dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code || 'No unit'}</span></td>
              <td className="admin-list-reported"><time dateTime={dispute.created_at} title={`Reported ${formatMalaysiaDate(dispute.created_at, { hour: '2-digit', minute: '2-digit' })}`}>{formatMalaysiaDate(dispute.created_at)}</time></td>
              <td className="admin-list-open-age">{age ? <IssueOpenAge age={age} durationOnly /> : '\u2014'}</td>
              <td><Handler dispute={dispute} showUnassignedLabel /></td>
              <td><IssueActivity dispute={dispute} residentFirst /></td>
              <td><button className="admin-list-open" type="button" disabled={queue.moving || queue.loading} title={`Open ${dispute.dispute_reference}`} aria-label={`View details for ${dispute.dispute_reference}`} onClick={() => onOpen(dispute.dispute_id)}><ChevronRight size={15} aria-hidden="true" /></button></td>
            </tr>;
              })}
                {!items.length && <tr className="admin-list-extra-row"><td colSpan={8}><p className="admin-dispute-empty-column">No {stage.label.toLowerCase()} issues.</p></td></tr>}
                {hasMore && <tr className="admin-list-extra-row"><td colSpan={8}><MoreCases stage={stage} group={group} queue={queue} /></td></tr>}
              </>}
            </tbody>;
          })}
        </table></div></div>;
}

export function StaffDisputesPage() {
  const { user } = useAuth();
  const canExport = user.role === 'ADMIN';
  const owner = `${user.user_id}:${user.role}`;
  const [chosenView, setView] = useListSessionState(owner, 'issues:view', 'board');
  const [issueType, setIssueType] = useListSessionState(owner, 'issues:category', '');
  const [assignment, setAssignment] = useListSessionState(owner, 'issues:handler', '');
  const [staff, setStaff] = useState([]), [staffLoading, setStaffLoading] = useState(true), [staffError, setStaffError] = useState(false);
  const [staffRetry, setStaffRetry] = useState(0);
  const userId = user.user_id;
  useEffect(() => {
    const controller = new AbortController();
    setStaffLoading(true);
    setStaffError(false);
    async function loadStaff() {
      try {
        const people = new Map();
        let page = 1, pages;
        do {
          const result = await getIssueCollaborationStaff(page++, { signal: controller.signal });
          for (const person of result.staff || []) {
            if (person.user_id !== userId) people.set(person.user_id, person);
          }
          pages = Number(result.pagination?.total_pages) || 0;
        } while (page <= pages && !controller.signal.aborted);
        if (!controller.signal.aborted) setStaff([...people.values()]);
      } catch {
        if (!controller.signal.aborted) setStaffError(true);
      } finally {
        if (!controller.signal.aborted) setStaffLoading(false);
      }
    }
    void loadStaff();
    return () => controller.abort();
  }, [userId, staffRetry]);
  const ownName = user.name || [user.first_name, user.last_name].filter(Boolean).join(' ') || (user.role === 'ADMIN' ? 'Admin' : 'Guard');
  const handlerOptions = useMemo(() => [...assignmentChoices, ...[...staff, { ...user, name: ownName }]
    .sort((a, b) => a.name.localeCompare(b.name)).map(person => ({
      value: person.user_id, label: person.name, searchText: person.role === 'ADMIN' ? 'Admin' : 'Guard', person
    }))], [ownName, staff, user]);
  const [{ sort, sortColumn }, setSortState] = useListSessionState(owner, 'issues:sort', { sort: 'LATEST_ACTIVITY', sortColumn: 'reported' });
  const setSort = (next, column = 'reported') => setSortState({ sort: next, sortColumn: column });
  const [status, setStatus] = useListSessionState(owner, 'issues:status', '', () => hasOpenOverWeekFilter() ? OPEN_OVER_WEEK : undefined);
  const [search, setSearch] = useSearchQuery({ owner, field: 'issues:search' }), [debounced, setDebounced] = useState(search.trim());
  const [selected, setSelected] = useIssueSelection();
  const [now, setNow] = useState(Date.now);
  const [exporting, setExporting] = useState(false), [exportError, setExportError] = useState('');
  const exportController = useRef(null);
  useEffect(() => () => exportController.current?.abort(), []);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const tabRefs = useRef([]);
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  useEffect(() => {
    const path = window.location.pathname;
    const sync = () => {
      if (window.location.pathname === path && hasOpenOverWeekFilter()) setStatus(OPEN_OVER_WEEK);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [setStatus]);
  function changeStatusFilter(next, clearSearch = false) {
    const url = new URL(window.location.href);
    if (next === OPEN_OVER_WEEK) url.searchParams.set('open_over_week', 'true');
    else url.searchParams.delete('open_over_week');
    if (clearSearch) url.searchParams.delete('search');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
    setStatus(next);
  }
  const openOverWeek = status === OPEN_OVER_WEEK;
  const filters = useMemo(() => ({ issueType, assignment, search: debounced, sort, openOverWeek }), [issueType, assignment, debounced, sort, openOverWeek]);
  const queue = useAdminDisputeQueue(filters, owner, status);
  const refreshChatActivity = useCallback(() => { void queue.reload({ quiet: true }); }, [queue.reload]);
  const stages = ADMIN_DISPUTE_STAGES.filter(stage => openOverWeek ? stage.status !== 'RESOLVED' : !status || stage.status === status);
  const visibleTotal = stages.reduce((sum, stage) => sum + Number(queue.groups[stage.status]?.pagination.total || 0), 0);
  const unassignedTotal = stages.reduce((sum, stage) => sum + Number(queue.groups[stage.status]?.pagination.unassigned || 0), 0);
  async function exportIssues() {
    if (!canExport || exportController.current) return;
    const controller = new AbortController();
    exportController.current = controller; setExporting(true); setExportError('');
    try {
      const issues = await loadIssueExport(filters, stages.map(stage => stage.status), getDisputes, controller.signal);
      if (!issues.length) { setExportError('No issues match the current filters.'); return; }
      const labels = [
        status && (openOverWeek ? openOverWeekLabel : ADMIN_DISPUTE_STAGES.find(stage => stage.status === status)?.label),
        issueType && disputeIssueLabel(issueType), assignment && handlerOptions.find(option => option.value === assignment)?.label,
        filters.search && `Search ${filters.search}`
      ];
      await downloadAuditedFile(new Blob([issuesCsv(issues)], { type: 'text/csv;charset=utf-8' }), {
        dataset: 'Issues', filename: csvExportFilename('Issues', labels), filters: labels,
        recordCount: issues.length, signal: controller.signal
      });
    } catch (error) {
      if (!controller.signal.aborted) setExportError(error.message || 'Unable to export issues. Please try again.');
    } finally {
      if (exportController.current === controller) exportController.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }
  const hasActiveFilters = Boolean(issueType || assignment || status || search.trim() || sort !== 'LATEST_ACTIVITY');
  function clearFilters() {
    changeStatusFilter('', true);
    setIssueType('');
    setAssignment('');
    setSort('LATEST_ACTIVITY');
    setSearch('');
    setDebounced('');
  }
  // Phones show only the board: the list table needs a wide screen.
  const phone = useMobileFilterLayout();
  const view = phone ? 'board' : chosenView;
  const mobileFilters = useMobileFilters(hasActiveFilters);
  const toolbarRef = useRef(null);
  const [narrowToolbar, setNarrowToolbar] = useState(false);
  const compactFilters = !phone && narrowToolbar;
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    const measure = () => setNarrowToolbar(toolbar.clientWidth < 980);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!phone && !compactFilters && mobileFilters.panel.open) mobileFilters.panel.onClose();
  }, [phone, compactFilters, mobileFilters.panel]);
  function tabKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? VIEWS.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length;
    setView(VIEWS[next].value); tabRefs.current[next]?.focus();
  }
  return <ProtectedLayout pageHeading={false}><section className={`admin-disputes-page admin-issues-minimal ${view === 'board' ? 'is-board-view' : 'compact-data-page'}`}>
    <header className="admin-disputes-heading">
      <div className="admin-disputes-heading-copy"><h1>Issues</h1><p className={queue.loading && !visibleTotal ? 'sr-only' : undefined}>{queue.loading && !visibleTotal ? 'Loading issues...' : <>{count(visibleTotal)} {visibleTotal === 1 ? 'issue' : 'issues'}<span aria-hidden="true"> · </span>{count(unassignedTotal)} unassigned</>}</p></div>
      <div className="admin-issue-actions"><button type="button" className="dispute-primary-button admin-issue-report-button" onClick={() => navigate('/issues/new')}><Plus size={16} aria-hidden="true" />Report for Resident</button></div>
    </header>
    {!phone && <div className="admin-disputes-viewbar"><div role="tablist" aria-label="Issue views">{VIEWS.map(({ value, label, icon: Icon }, index) => <button key={value}
      ref={node => { tabRefs.current[index] = node; }} role="tab" id={`admin-dispute-tab-${value}`} aria-controls="admin-dispute-workspace" aria-selected={view === value}
      tabIndex={view === value ? 0 : -1} type="button" onClick={() => setView(value)} onKeyDown={event => tabKey(event, index)}><Icon size={15} />{label}</button>)}</div>
    </div>}
    <fieldset ref={toolbarRef} className="admin-disputes-filters" disabled={queue.moving || exporting}><legend className="sr-only">Filter issues</legend>
      <div className="admin-disputes-search"><Search size={16} aria-hidden="true" /><input aria-label="Search issues" type="search" maxLength={120} value={search.trim() ? search : ''} onChange={event => setSearch(event.target.value)} placeholder="Search issues, tracking, courier, unit or room" /><MobileFilterToggle {...mobileFilters.toggle} forced={compactFilters} /></div>
      <MobileFilterPanel {...mobileFilters.panel} force={compactFilters} onReset={clearFilters}><div className="admin-disputes-selects">
        <ParcelFilterDropdown id="issue-status" icon={Filter} label="Status:" value={status} onChange={changeStatusFilter}
          options={[{ value: '', label: 'All' }, { value: OPEN_OVER_WEEK, label: openOverWeekLabel }, ...ADMIN_DISPUTE_STAGES.map(stage => ({ value: stage.status, label: stage.label }))]} />
        <ParcelFilterDropdown id="issue-type" icon={MessageSquare} label="Category:" ariaLabel="Issue category" value={issueType} onChange={setIssueType}
          options={[{ value: '', label: 'All' }, ...DISPUTE_ISSUE_TYPES]} />
        {((!phone && !compactFilters) || mobileFilters.panel.open) && <ParcelFilterDropdown id="assignment" mobileInline icon={Users} label="Handlers:" value={assignment} onChange={setAssignment}
          options={handlerOptions} renderOption={option => <IssueStaffFilterOption {...option} />}
          search={{ label: 'Search name', afterOptions: assignmentChoices.length, loading: staffLoading, error: staffError, onRetry: () => setStaffRetry(value => value + 1) }} />}
        <ParcelFilterDropdown id="issue-sort" desktopOnly icon={ArrowDownUp} label="Sort:" value={sort} onChange={setSort} options={ISSUE_SORT_OPTIONS} />
        <MobileSortOptions id="issue-sort" options={ISSUE_SORT_OPTIONS} value={sort} onChange={setSort} />
      </div></MobileFilterPanel>
      {hasActiveFilters && !phone && !compactFilters && <button className="parcel-reset-button admin-issues-reset" type="button" onClick={clearFilters} title="Clear filters" aria-label="Clear filters">
        <X size={16} aria-hidden="true" />
      </button>}
      {canExport && <button type="button" className="admin-issues-export" aria-busy={exporting} disabled={exporting || queue.loading || !visibleTotal || search.trim() !== debounced} onClick={exportIssues} aria-label="Export issues" title="Export issues">
        <Download size={16} aria-hidden="true" /><span className="export-label">Export</span>
      </button>}
    </fieldset>
    {exportError && <RequestError message={exportError} />}
    {queue.error && <RequestError message={queue.error} busy={queue.loading || queue.moving} onRetry={() => queue.reload()} />}
    {queue.moving && <div className="admin-disputes-progress" role="status"><Spinner label="Updating issue..." /></div>}
    <div className="admin-dispute-workspace" id="admin-dispute-workspace" role={phone ? undefined : 'tabpanel'} aria-labelledby={phone ? undefined : `admin-dispute-tab-${view}`} aria-busy={queue.loading}>
      {queue.loading && !Object.keys(queue.groups).length ? <div className="admin-disputes-state"><LoadingSkeleton label="Loading issues" /></div>
        : assignment === 'UNREAD_MENTIONS' && !visibleTotal && !queue.error
          ? <p className="admin-disputes-state" role="status">No unread mentions.</p> : <>
        {queue.loading && <div className="admin-disputes-progress" role="status"><Spinner label="Updating view..." /></div>}
        {phone && <MobileIssueBoard stages={stages} queue={queue} now={now} onOpen={setSelected} />}
        {!phone && view === 'board' && <IssueBoard>{ADMIN_DISPUTE_STAGES.map(stage =>
          <BoardColumn key={stage.status} stage={stage} group={stages.some(visible => visible.status === stage.status) ? queue.groups[stage.status] : undefined} queue={queue} now={now} onOpen={setSelected} />)}
        </IssueBoard>}
        {view === 'list' && <DisputeList stages={stages} queue={queue} onOpen={setSelected} now={now} sort={sort} sortColumn={sortColumn} onSort={setSort} />}
      </>}
    </div>
  </section>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={queue.reload} onMessageSent={refreshChatActivity} onMessagesRead={refreshChatActivity} />}
  </ProtectedLayout>;
}
