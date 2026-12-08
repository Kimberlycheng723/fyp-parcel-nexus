import { AlertCircle, ArrowDown, ArrowDownUp, ArrowUp, ChevronRight, Columns3, Download, Filter, List, LoaderCircle, MessageSquare, Plus, RefreshCw, Search, SlidersHorizontal, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProtectedLayout } from '../components/ProtectedLayout.jsx';
import { Handler, IssueOpenAge, IssueActivity, StaffIssueCard } from '../components/StaffIssueCard.jsx';
import { StaffDisputeDetailModal } from '../components/StaffDisputeDetailModal.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ParcelFilterDropdown } from '../components/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilters } from '../components/MobileFilters.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { useAdminDisputeQueue } from '../hooks/useAdminDisputeQueue.js';
import { useIssueSelection } from '../hooks/useIssueSelection.js';
import { ADMIN_DISPUTE_STAGES, adminIssueCardTitle, issueOpenAge } from '../utils/adminDisputes.js';
import { DISPUTE_ISSUE_TYPES, disputeIssueLabel, formatMalaysiaDate } from '../utils/disputes.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { getQueryParam, navigate } from '../utils/navigation.js';
import { getDisputes } from '../services/api.js';
import { issuesCsv, loadIssueExport } from '../utils/issueExport.js';
import { csvExportFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';

const VIEWS = [{ value: 'board', label: 'Board', icon: Columns3 }, { value: 'list', label: 'List', icon: List }];
const ISSUE_SORT_OPTIONS = [{ value: 'LATEST_ACTIVITY', label: 'Latest activity' }, { value: 'OLDEST_ACTIVITY', label: 'Most inactive first' }, { value: 'NEWEST', label: 'Newest raised' }, { value: 'OLDEST', label: 'Oldest raised' }];
const count = value => (Number(value) || 0).toLocaleString('en-MY');
const OPEN_OVER_WEEK = 'OPEN_OVER_WEEK';
const openOverWeekLabel = 'Open over 7 days';
const hasOpenOverWeekFilter = () => getQueryParam('open_over_week') === 'true';

function MoreCases({ stage, group, queue }) {
  if (!group || group.pagination.page >= group.pagination.total_pages) return null;
  return <div className="admin-case-more">{queue.moreErrors[stage.status] && <p role="alert">{queue.moreErrors[stage.status]}</p>}
    <button type="button" disabled={queue.moving || queue.loading || queue.more[stage.status]} onClick={() => queue.loadMore(stage.status)}>
      {queue.more[stage.status] ? <Spinner label="Loading cases" /> : <ChevronRight size={14} />}
      {queue.moreErrors[stage.status] ? 'Try again' : 'Load more'} {stage.label.toLowerCase()}
    </button><span>{count(group.items.length)} of {count(group.pagination.total)}</span>
  </div>;
}

function BoardColumn({ stage, group, queue, now, onOpen }) {
  return <section aria-label={stage.label} className={`admin-dispute-column tone-${stage.tone}`}>
    <header><i /><h2>{stage.label}</h2><span>{count(group?.pagination.total)}</span></header>
    <div className="admin-dispute-column-body">
      {group?.items.length ? group.items.map(dispute => <StaffIssueCard key={dispute.dispute_id} dispute={dispute} onOpen={onOpen}
        now={now} disabled={queue.moving || queue.loading} />) : <p className="admin-dispute-empty-column">No {stage.label.toLowerCase()} issues.</p>}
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
            <th scope="col">Handler</th>
            <th scope="col">Messages</th>
            <th scope="col"><span className="sr-only">Open case</span></th>
          </tr></thead>
          {stages.map(stage => {
            const group = queue.groups[stage.status], items = group?.items || [], collapsed = !!closed[stage.status];
            const hasMore = group && group.pagination.page < group.pagination.total_pages;
            return <tbody className={`admin-dispute-list-group tone-${stage.tone}`} key={stage.status} id={`dispute-list-${stage.status}`} aria-labelledby={`dispute-list-toggle-${stage.status}`}>
              <tr className="admin-list-group-row"><th scope="rowgroup" colSpan={8}>
                <button type="button" id={`dispute-list-toggle-${stage.status}`} className="admin-dispute-group-toggle" aria-expanded={!collapsed}
                  onClick={() => setClosed(current => ({ ...current, [stage.status]: !current[stage.status] }))}>
                  <ChevronRight size={15} className={collapsed ? '' : 'is-open'} /><strong>{stage.label}</strong><span>{count(group?.pagination.total)}</span>
                </button>
              </th></tr>
              {!collapsed && <>{items.map(dispute => {
            const title = adminIssueCardTitle(dispute), age = issueOpenAge(dispute, now);
            const room = dispute.parcel?.parcel_room_name?.trim() ? parcelRoomLabel(dispute.parcel) : '';
            return <tr key={dispute.dispute_id} className={`admin-list-issue-row${age?.overdue ? ' is-overdue' : ''}`} aria-disabled={queue.moving || queue.loading || undefined} onClick={event => openRow(event, dispute)}>
              <td className="admin-list-case"><button type="button" data-dispute-id={dispute.dispute_id} disabled={queue.moving || queue.loading} onClick={() => onOpen(dispute.dispute_id)} aria-label={`Open issue ${dispute.dispute_reference}`}><strong title={title}>{title}</strong></button></td>
              <td><span className={`admin-list-room${room ? '' : ' is-empty'}`} title={room || undefined}>{room || '\u2014'}</span></td>
              <td><span className="admin-list-unit">{dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code || 'No unit'}</span></td>
              <td className="admin-list-reported"><time dateTime={dispute.created_at} title={`Reported ${formatMalaysiaDate(dispute.created_at, { hour: '2-digit', minute: '2-digit' })}`}>{formatMalaysiaDate(dispute.created_at)}</time></td>
              <td className="admin-list-open-age">{age ? <IssueOpenAge age={age} durationOnly /> : '\u2014'}</td>
              <td><Handler dispute={dispute} /></td>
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

export function StaffIssuesWorkspace() {
  const { user } = useAuth();
  const [view, setView] = useState('board'), [issueType, setIssueType] = useState(''), [assignment, setAssignment] = useState('');
  const [{ sort, sortColumn }, setSortState] = useState({ sort: 'LATEST_ACTIVITY', sortColumn: 'reported' });
  const setSort = (next, column = 'reported') => setSortState({ sort: next, sortColumn: column });
  const [status, setStatus] = useState(() => hasOpenOverWeekFilter() ? OPEN_OVER_WEEK : '');
  const [search, setSearch] = useSearchQuery(), [debounced, setDebounced] = useState(search);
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
    const sync = () => setStatus(current => hasOpenOverWeekFilter() ? OPEN_OVER_WEEK : current === OPEN_OVER_WEEK ? '' : current);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function changeStatusFilter(next) {
    const url = new URL(window.location.href);
    if (next === OPEN_OVER_WEEK) url.searchParams.set('open_over_week', 'true');
    else url.searchParams.delete('open_over_week');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
    setStatus(next);
  }
  const openOverWeek = status === OPEN_OVER_WEEK;
  const filters = useMemo(() => ({ issueType, assignment, search: debounced, sort, openOverWeek }), [issueType, assignment, debounced, sort, openOverWeek]);
  const queue = useAdminDisputeQueue(filters, user);
  const stages = ADMIN_DISPUTE_STAGES.filter(stage => openOverWeek ? stage.status !== 'RESOLVED' : !status || stage.status === status);
  const total = ADMIN_DISPUTE_STAGES.reduce((sum, stage) => sum + Number(queue.groups[stage.status]?.pagination.total || 0), 0);
  const visibleTotal = stages.reduce((sum, stage) => sum + Number(queue.groups[stage.status]?.pagination.total || 0), 0);
  async function exportIssues() {
    if (exportController.current) return;
    const controller = new AbortController();
    exportController.current = controller; setExporting(true); setExportError('');
    try {
      const issues = await loadIssueExport(filters, stages.map(stage => stage.status), getDisputes, controller.signal);
      if (!issues.length) { setExportError('No issues match the current filters.'); return; }
      const labels = [
        status && (openOverWeek ? openOverWeekLabel : ADMIN_DISPUTE_STAGES.find(stage => stage.status === status)?.label),
        issueType && disputeIssueLabel(issueType), assignment && (assignment === 'MINE' ? 'Assigned to me' : 'Unassigned'),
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
  const filterCount = [issueType, assignment, status].filter(Boolean).length;
  const mobileFilters = useMobileFilters(filterCount || sort !== 'LATEST_ACTIVITY');
  const activeFilters = [
    status && { key: 'status', label: openOverWeek ? openOverWeekLabel : ADMIN_DISPUTE_STAGES.find(stage => stage.status === status)?.label, clear: () => changeStatusFilter('') },
    issueType && { key: 'issue', label: disputeIssueLabel(issueType), clear: () => setIssueType('') },
    assignment && { key: 'assignment', label: assignment === 'MINE' ? 'Assigned to me' : 'Unassigned', clear: () => setAssignment('') }
  ].filter(Boolean);
  function tabKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? VIEWS.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length;
    setView(VIEWS[next].value); tabRefs.current[next]?.focus();
  }
  return <ProtectedLayout pageHeading={false}><section className={`admin-disputes-page admin-issues-minimal${view === 'list' ? ' compact-data-page' : ''}`}>
    <header className="admin-disputes-heading"><div><span className="admin-disputes-symbol"><MessageSquare size={21} aria-hidden="true" /></span>
      <div><h1>Issues</h1><p>{queue.loading && !total ? 'Loading cases...' : `${count(total)} cases`}<span aria-hidden="true"> · </span>{count(queue.groups.ESCALATED?.pagination.total)} escalated</p></div></div>
      <div className="admin-issue-actions"><button type="button" className="dispute-primary-button admin-issue-report-button" onClick={() => navigate('/issues/new')}><Plus size={16} aria-hidden="true" />Report for resident</button></div>
    </header>
    <div className="admin-disputes-viewbar"><div role="tablist" aria-label="Issue views">{VIEWS.map(({ value, label, icon: Icon }, index) => <button key={value}
      ref={node => { tabRefs.current[index] = node; }} role="tab" id={`admin-dispute-tab-${value}`} aria-controls="admin-dispute-workspace" aria-selected={view === value}
      tabIndex={view === value ? 0 : -1} type="button" onClick={() => setView(value)} onKeyDown={event => tabKey(event, index)}><Icon size={15} />{label}</button>)}</div>
    </div>
    <fieldset className="admin-disputes-filters" disabled={queue.moving || exporting}><legend className="sr-only">Filter issues</legend>
      <div className="admin-disputes-search"><Search size={16} aria-hidden="true" /><input aria-label="Search issues" type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search cases, tracking, courier or unit" /><MobileFilterToggle {...mobileFilters.toggle} /></div>
      <MobileFilterPanel {...mobileFilters.panel} onReset={() => { changeStatusFilter(''); setIssueType(''); setAssignment(''); setSort('LATEST_ACTIVITY'); }}><div className="admin-disputes-selects"><span className="admin-disputes-filter-symbol" title={`${filterCount} active filters`}><SlidersHorizontal size={16} aria-hidden="true" /></span>
        <ParcelFilterDropdown id="issue-status" icon={Filter} label="Status:" value={status} onChange={changeStatusFilter}
          options={[{ value: '', label: 'All' }, { value: OPEN_OVER_WEEK, label: openOverWeekLabel }, ...ADMIN_DISPUTE_STAGES.map(stage => ({ value: stage.status, label: stage.label }))]} />
        <ParcelFilterDropdown id="issue-type" icon={MessageSquare} label="Type:" ariaLabel="Issue type" value={issueType} onChange={setIssueType}
          options={[{ value: '', label: 'All' }, ...DISPUTE_ISSUE_TYPES]} />
        <ParcelFilterDropdown id="assignment" icon={Users} label="Handler:" ariaLabel="Assignment" value={assignment} onChange={setAssignment}
          options={[{ value: '', label: 'All' }, { value: 'MINE', label: 'Assigned to me' }, { value: 'UNASSIGNED', label: 'Unassigned' }]} />
        <ParcelFilterDropdown id="issue-sort" className="desktop-sort-dropdown" icon={ArrowDownUp} label="Sort:" value={sort} onChange={setSort} options={ISSUE_SORT_OPTIONS} />
        <MobileSortOptions id="issue-sort" options={ISSUE_SORT_OPTIONS} value={sort} onChange={setSort} />
      </div></MobileFilterPanel>
      <button type="button" className="admin-issues-export" aria-busy={exporting} disabled={exporting || queue.loading || !visibleTotal || search.trim() !== debounced} onClick={exportIssues} aria-label="Export issues" title="Export issues">
        {exporting ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}<span className="export-label">Export</span>
      </button>
    </fieldset>
    {exportError && <p className="admin-issues-export-error" role="alert">{exportError}</p>}
    {!!activeFilters.length && <div className="admin-disputes-active-filters">{activeFilters.map(filter => <button type="button" key={filter.key} disabled={queue.moving} aria-label={`Clear ${filter.label} filter`} onClick={filter.clear}>{filter.label}<X size={12} /></button>)}<button type="button" disabled={queue.moving} onClick={() => { changeStatusFilter(''); setIssueType(''); setAssignment(''); }}>Clear all</button></div>}
    {queue.error && <div className="admin-disputes-error" role="alert"><AlertCircle size={18} /><span>{queue.error}</span><button type="button" disabled={queue.loading || queue.moving} onClick={() => queue.reload()}><RefreshCw size={14} />Try again</button></div>}
    {queue.moving && <div className="admin-disputes-progress" role="status"><Spinner label="Updating issue..." /></div>}
    <div className="admin-dispute-workspace" id="admin-dispute-workspace" role="tabpanel" aria-labelledby={`admin-dispute-tab-${view}`} aria-busy={queue.loading}>
      {queue.loading && !Object.keys(queue.groups).length ? <div className="admin-disputes-state"><Spinner label="Loading issues..." /></div> : <>
        {queue.loading && <div className="admin-disputes-progress" role="status"><Spinner label="Updating view..." /></div>}
        {view === 'board' && <div className="admin-dispute-board-scroll" role="region" aria-label="Issue lifecycle board" tabIndex={0}>
          <div className="admin-dispute-board" style={{ '--dispute-columns': ADMIN_DISPUTE_STAGES.length }}>{ADMIN_DISPUTE_STAGES.map(stage =>
            <BoardColumn key={stage.status} stage={stage} group={stages.some(visible => visible.status === stage.status) ? queue.groups[stage.status] : undefined} queue={queue} now={now} onOpen={setSelected} />)}</div>
        </div>}
        {view === 'list' && <DisputeList stages={stages} queue={queue} onOpen={setSelected} now={now} sort={sort} sortColumn={sortColumn} onSort={setSort} />}
      </>}
    </div>
  </section>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={queue.reload} onMessagesRead={queue.reload} />}
  </ProtectedLayout>;
}

export const AdminDisputesPage = StaffIssuesWorkspace;
