import { AlertCircle, ArrowDown, ArrowDownUp, ArrowUp, ChevronLeft, ChevronRight, Columns3, List, MessageSquare, Plus, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProtectedLayout } from '../components/ProtectedLayout.jsx';
import { Handler, InactivityAlert, IssueActivity, StaffIssueCard } from '../components/StaffIssueCard.jsx';
import { StaffDisputeDetailModal } from '../components/StaffDisputeDetailModal.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { useAdminDisputeQueue } from '../hooks/useAdminDisputeQueue.js';
import { useIssueSelection } from '../hooks/useIssueSelection.js';
import { ADMIN_DISPUTE_STAGES, adminIssueCardTitle, adminIssueInactivity, adminIssueLastUpdated } from '../utils/adminDisputes.js';
import { DISPUTE_ISSUE_TYPES, disputeIssueLabel, formatMalaysiaDate } from '../utils/disputes.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { navigate } from '../utils/navigation.js';

const VIEWS = [{ value: 'board', label: 'Board', icon: Columns3 }, { value: 'list', label: 'List', icon: List }];
const count = value => (Number(value) || 0).toLocaleString('en-MY');

function MoreCases({ stage, group, queue }) {
  if (!group || group.pagination.page >= group.pagination.total_pages) return null;
  return <div className="admin-case-more">{queue.moreErrors[stage.status] && <p role="alert">{queue.moreErrors[stage.status]}</p>}
    <button type="button" disabled={queue.moving || queue.loading || queue.more[stage.status]} onClick={() => queue.loadMore(stage.status)}>
      {queue.more[stage.status] ? <Spinner label="Loading cases" /> : <ChevronRight size={14} />}
      {queue.moreErrors[stage.status] ? 'Try again' : 'Load more'} {stage.label.toLowerCase()}
    </button><span>{count(group.items.length)} of {count(group.pagination.total)}</span>
  </div>;
}

function DisputeList({ stages, queue, onOpen, now, sort, onSort }) {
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
  const reportedOrder = sort === 'NEWEST' ? 'descending' : sort === 'OLDEST' ? 'ascending' : 'none';
  const updatedOrder = sort === 'LATEST_ACTIVITY' ? 'descending' : sort === 'OLDEST_ACTIVITY' ? 'ascending' : 'none';
  const ReportedSortIcon = reportedOrder === 'none' ? ArrowDownUp : reportedOrder === 'ascending' ? ArrowUp : ArrowDown;
  const UpdatedSortIcon = updatedOrder === 'none' ? ArrowDownUp : updatedOrder === 'ascending' ? ArrowUp : ArrowDown;
  return <div className="admin-dispute-list compact-table-frame"><div className="admin-dispute-table-scroll" tabIndex={0} role="region" aria-label="Issue records"><table className="system-compact-table">
          <colgroup><col className="admin-case-col-title" /><col className="admin-case-col-room" /><col className="admin-case-col-unit" /><col className="admin-case-col-date" /><col className="admin-case-col-updated" /><col className="admin-case-col-handler" /><col className="admin-case-col-activity" /><col className="admin-case-col-action" /></colgroup>
          <thead><tr>
            <th scope="col">Issue category</th>
            <th scope="col">Parcel room</th>
            <th scope="col">Unit</th>
            <th scope="col" aria-sort={reportedOrder}><button type="button" className="admin-list-sort" aria-label="Sort by reported date" title={sort === 'NEWEST' ? 'Oldest reports first' : 'Newest reports first'} disabled={queue.moving} onClick={() => onSort(sort === 'NEWEST' ? 'OLDEST' : 'NEWEST')}>Reported<ReportedSortIcon size={12} aria-hidden="true" /></button></th>
            <th scope="col" aria-sort={updatedOrder}><button type="button" className="admin-list-sort" aria-label="Sort by last updated" title={sort === 'OLDEST_ACTIVITY' ? 'Most recently updated first' : 'Most inactive first'} disabled={queue.moving} onClick={() => onSort(sort === 'OLDEST_ACTIVITY' ? 'LATEST_ACTIVITY' : 'OLDEST_ACTIVITY')}>Last updated<UpdatedSortIcon size={12} aria-hidden="true" /></button></th>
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
                  <ChevronRight size={15} className={collapsed ? '' : 'is-open'} /><i /><strong>{stage.label}</strong><span>{count(group?.pagination.total)}</span>
                </button>
              </th></tr>
              {!collapsed && <>{items.map(dispute => {
            const title = adminIssueCardTitle(dispute), inactivity = adminIssueInactivity(dispute, now);
            const updated = adminIssueLastUpdated(dispute, now);
            const room = dispute.parcel?.parcel_room_name?.trim() ? parcelRoomLabel(dispute.parcel) : '';
            return <tr key={dispute.dispute_id} className={`admin-list-issue-row${inactivity?.tone === 'urgent' ? ' is-overdue' : ''}`} aria-disabled={queue.moving || queue.loading || undefined} onClick={event => openRow(event, dispute)}>
              <td className="admin-list-case"><button type="button" data-dispute-id={dispute.dispute_id} disabled={queue.moving || queue.loading} onClick={() => onOpen(dispute.dispute_id)} aria-label={`Open issue ${dispute.dispute_reference}`}><strong title={title}>{title}</strong></button></td>
              <td><span className={`admin-list-room${room ? '' : ' is-empty'}`} title={room || undefined}>{room || '\u2014'}</span></td>
              <td><span className="admin-list-unit">{dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code || 'No unit'}</span></td>
              <td><time dateTime={dispute.created_at} title={`Reported ${formatMalaysiaDate(dispute.created_at, { hour: '2-digit', minute: '2-digit' })}`}>{formatMalaysiaDate(dispute.created_at)}</time></td>
              <td className="admin-list-updated">{inactivity ? <InactivityAlert inactivity={inactivity} /> : updated ? <time dateTime={updated.dateTime} title={`Last updated ${formatMalaysiaDate(updated.dateTime, { hour: '2-digit', minute: '2-digit' })}`}>{updated.label}</time> : '\u2014'}</td>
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
  const [view, setView] = useState('board'), [issueType, setIssueType] = useState(''), [assignment, setAssignment] = useState(''), [status, setStatus] = useState(''), [sort, setSort] = useState('LATEST_ACTIVITY');
  const [search, setSearch] = useSearchQuery(), [debounced, setDebounced] = useState(search);
  const [selected, setSelected] = useIssueSelection();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const boardRef = useRef(null), tabRefs = useRef([]);
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const filters = useMemo(() => ({ issueType, assignment, search: debounced, sort }), [issueType, assignment, debounced, sort]);
  const queue = useAdminDisputeQueue(filters, user);
  const stages = status ? ADMIN_DISPUTE_STAGES.filter(stage => stage.status === status) : ADMIN_DISPUTE_STAGES;
  const total = ADMIN_DISPUTE_STAGES.reduce((sum, stage) => sum + Number(queue.groups[stage.status]?.pagination.total || 0), 0);
  const filterCount = [issueType, assignment, status].filter(Boolean).length;
  const activeFilters = [
    status && { key: 'status', label: ADMIN_DISPUTE_STAGES.find(stage => stage.status === status)?.label, clear: () => setStatus('') },
    issueType && { key: 'issue', label: disputeIssueLabel(issueType), clear: () => setIssueType('') },
    assignment && { key: 'assignment', label: assignment === 'MINE' ? 'Assigned to me' : 'Unassigned', clear: () => setAssignment('') }
  ].filter(Boolean);
  const scrollBoard = direction => boardRef.current?.scrollBy({ left: direction * boardRef.current.clientWidth * .7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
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
      {view === 'board' && <div className="admin-board-scroll-buttons"><button type="button" title="Scroll statuses left" aria-label="Scroll statuses left" onClick={() => scrollBoard(-1)}><ChevronLeft size={16} /></button><button type="button" title="Scroll statuses right" aria-label="Scroll statuses right" onClick={() => scrollBoard(1)}><ChevronRight size={16} /></button></div>}
    </div>
    <fieldset className="admin-disputes-filters" disabled={queue.moving}><legend className="sr-only">Filter issues</legend>
      <label className="admin-disputes-search"><Search size={16} /><input aria-label="Search issues" type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search cases, tracking, courier or unit" /></label>
      <div className="admin-disputes-selects"><span className="admin-disputes-filter-symbol" title={`${filterCount} active filters`}><SlidersHorizontal size={16} aria-hidden="true" /></span>
        <label><span className="sr-only">Status</span><select aria-label="Status" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{ADMIN_DISPUTE_STAGES.map(stage => <option key={stage.status} value={stage.status}>{stage.label}</option>)}</select></label>
        <label><span className="sr-only">Issue type</span><select aria-label="Issue type" value={issueType} onChange={event => setIssueType(event.target.value)}><option value="">All issues</option>{DISPUTE_ISSUE_TYPES.map(issue => <option key={issue.value} value={issue.value}>{issue.label}</option>)}</select></label>
        <label><span className="sr-only">Assignment</span><select aria-label="Assignment" value={assignment} onChange={event => setAssignment(event.target.value)}><option value="">All handlers</option><option value="MINE">Assigned to me</option><option value="UNASSIGNED">Unassigned</option></select></label>
        <label className="admin-disputes-sort"><ArrowDownUp size={14} /><span className="sr-only">Sort</span><select aria-label="Sort" value={sort} onChange={event => setSort(event.target.value)}><option value="LATEST_ACTIVITY">Latest activity</option><option value="OLDEST_ACTIVITY">Most inactive first</option><option value="NEWEST">Newest raised</option><option value="OLDEST">Oldest raised</option></select></label>
      </div>
    </fieldset>
    {!!activeFilters.length && <div className="admin-disputes-active-filters">{activeFilters.map(filter => <button type="button" key={filter.key} disabled={queue.moving} aria-label={`Clear ${filter.label} filter`} onClick={filter.clear}>{filter.label}<X size={12} /></button>)}<button type="button" disabled={queue.moving} onClick={() => { setStatus(''); setIssueType(''); setAssignment(''); }}>Clear all</button></div>}
    {queue.error && <div className="admin-disputes-error" role="alert"><AlertCircle size={18} /><span>{queue.error}</span><button type="button" disabled={queue.loading || queue.moving} onClick={() => queue.reload()}><RefreshCw size={14} />Try again</button></div>}
    {queue.moving && <div className="admin-disputes-progress" role="status"><Spinner label="Updating issue..." /></div>}
    <div className="admin-dispute-workspace" id="admin-dispute-workspace" role="tabpanel" aria-labelledby={`admin-dispute-tab-${view}`} aria-busy={queue.loading}>
      {queue.loading && !Object.keys(queue.groups).length ? <div className="admin-disputes-state"><Spinner label="Loading issues..." /></div> : <>
        {queue.loading && <div className="admin-disputes-progress" role="status"><Spinner label="Updating view..." /></div>}
        {view === 'board' && <div className="admin-dispute-board-scroll" ref={boardRef} role="region" aria-label="Issue lifecycle board" tabIndex={0}>
          <div className="admin-dispute-board" style={{ '--dispute-columns': stages.length }}>{stages.map(stage => {
            const group = queue.groups[stage.status];
            return <section key={stage.status} aria-label={stage.label} className={`admin-dispute-column tone-${stage.tone}`}>
              <header><i /><h2>{stage.label}</h2><span>{count(group?.pagination.total)}</span></header>
              <div className="admin-dispute-column-body">{group?.items.length ? group.items.map(dispute => <StaffIssueCard key={dispute.dispute_id} dispute={dispute} onOpen={setSelected}
                now={now} disabled={queue.moving || queue.loading} />)
                : <p className="admin-dispute-empty-column">No {stage.label.toLowerCase()} issues.</p>}
                <MoreCases stage={stage} group={group} queue={queue} />
              </div>
            </section>;
          })}</div>
        </div>}
        {view === 'list' && <DisputeList stages={stages} queue={queue} onOpen={setSelected} now={now} sort={sort} onSort={setSort} />}
      </>}
    </div>
  </section>
    {selected && <StaffDisputeDetailModal key={selected} disputeId={selected} presentation="drawer" onClose={() => setSelected(null)} onChanged={queue.reload} />}
  </ProtectedLayout>;
}

export const AdminDisputesPage = StaffIssuesWorkspace;
