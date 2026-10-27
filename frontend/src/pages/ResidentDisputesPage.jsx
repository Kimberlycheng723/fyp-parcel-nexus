import { AlertCircle, ArrowDownUp, ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { getDisputes } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import {
  disputeIssueLabel,
  residentIssueStatusLabel,
  RESIDENT_ISSUE_STATUS_TABS as STATUS_TABS,
  RESIDENT_ISSUE_SORTS,
  formatMalaysiaDate
} from "../utils/disputes.js";

const PAGE_LIMIT = 10;

function DisputeStatus({ status }) {
  const tone = ['IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN'].includes(status) ? 'in_review_guard' : status.toLowerCase();
  return <span className={`dispute-status status-${tone}`}>{residentIssueStatusLabel(status)}</span>;
}

export function ResidentDisputesPage() {
  const [activeTab, setActiveTab] = useState(STATUS_TABS[0]);
  const [disputes, setDisputes] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 });
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState('NEWEST');
  const requestRef = useRef(null);

  useEffect(() => {
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = window.setTimeout(() => { setDebouncedSearch(query); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  const loadDisputes = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    setError("");

    try {
      const currentRequest = getDisputes({
        status: activeTab.status,
        search: debouncedSearch,
        sort,
        page,
        limit: PAGE_LIMIT
      }, { signal: controller.signal });
      const countRequests = STATUS_TABS.map((tab) => {
        if (tab.key === activeTab.key && page === 1) return currentRequest;
        return getDisputes({ status: tab.status, search: debouncedSearch, sort: 'NEWEST', page: 1, limit: 1 }, { signal: controller.signal });
      });
      const [currentData, countData] = await Promise.all([
        currentRequest,
        Promise.all(countRequests)
      ]);

      if (controller.signal.aborted) return;
      setDisputes(currentData.disputes || []);
      setPagination(currentData.pagination || { page, total: 0, total_pages: 0 });
      setCounts(Object.fromEntries(
        STATUS_TABS.map((tab, index) => [tab.key, Number(countData[index]?.pagination?.total || 0)])
      ));
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.message || "Unable to load your issues.");
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [activeTab, page, debouncedSearch, sort]);

  useEffect(() => {
    void loadDisputes();
    return () => requestRef.current?.abort();
  }, [loadDisputes]);

  function selectTab(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  function openDispute(disputeId) {
    navigate(`/issues/${disputeId}`);
  }

  const firstRow = pagination.total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const lastRow = Math.min(page * PAGE_LIMIT, Number(pagination.total || 0));

  return (
    <ProtectedLayout pageActions={
      <button className="dispute-primary-button" type="button" onClick={() => navigate("/issues/new")}>
        <Plus size={17} /> Report an issue
      </button>
    }>
      <section className="resident-disputes-page compact-data-page animate-rise">
        <nav className="dispute-tabs" aria-label="Issue status filters">
          {STATUS_TABS.map((tab) => (
            <button
              className={activeTab.key === tab.key ? "active" : ""}
              type="button"
              aria-pressed={activeTab.key === tab.key}
              onClick={() => selectTab(tab)}
              key={tab.key}
            >
              {tab.label} <span>{counts[tab.key] || 0}</span>
            </button>
          ))}
        </nav>

        <div className="resident-issue-list-toolbar">
          <label className="resident-issue-list-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Search issues" placeholder="Search report ID, tracking number, issue type or short summary" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label className="resident-issue-list-sort">
            <ArrowDownUp size={16} aria-hidden="true" /><span className="sr-only">Sort issues</span>
            <select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}>
              {RESIDENT_ISSUE_SORTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>

        {error && (
          <div className="dispute-message error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button type="button" onClick={loadDisputes}><RefreshCw size={15} /> Retry</button>
          </div>
        )}

        {isLoading ? (
          <div className="disputes-state"><Spinner label="Loading issues..." /></div>
        ) : disputes.length === 0 ? (
          <div className="disputes-state empty">
            <AlertCircle size={25} />
            <strong>{debouncedSearch ? 'No matching issues.' : activeTab.key === "ALL" ? "No issues raised yet." : `No ${activeTab.label.toLowerCase()} issues.`}</strong>
            {debouncedSearch ? <span>Try another report ID, tracking number, issue type or short summary.</span> : activeTab.key === "ALL" && <span>Parcel-related issues you report will appear here.</span>}
          </div>
        ) : (
          <>
            <div className="resident-disputes-table-wrap compact-table-frame compact-table-has-footer">
              <table className="resident-disputes-table system-compact-table">
                <thead>
                  <tr>
                    <th>Issue ID</th>
                    <th>Tracking Number</th>
                    <th>Courier</th>
                    <th>Issue Type</th>
                    <th>Status</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {disputes.map((dispute) => (
                    <tr tabIndex={0} onClick={() => openDispute(dispute.dispute_id)} onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") openDispute(dispute.dispute_id);
                    }} key={dispute.dispute_id}>
                      <td><strong>{dispute.dispute_reference}</strong><small>{formatMalaysiaDate(dispute.created_at)}</small></td>
                      <td><strong title={dispute.parcel.tracking_number}>{dispute.parcel.tracking_number}</strong></td>
                      <td>{dispute.parcel.courier_name}</td>
                      <td>{disputeIssueLabel(dispute.issue_type)}{dispute.summary && <small className="resident-issue-summary">{dispute.summary}</small>}</td>
                      <td><DisputeStatus status={dispute.status} /></td>
                      <td><ChevronRight size={17} aria-hidden="true" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="resident-dispute-card-list">
              {disputes.map((dispute) => (
                <button type="button" className="resident-dispute-card" onClick={() => openDispute(dispute.dispute_id)} key={dispute.dispute_id}>
                  <span className="resident-dispute-card-top">
                    <strong>{dispute.dispute_reference}</strong>
                    <DisputeStatus status={dispute.status} />
                  </span>
                  <span className="resident-dispute-card-tracking">{dispute.parcel.tracking_number}</span>
                  <span className="resident-dispute-card-detail"><b>Courier</b>{dispute.parcel.courier_name}</span>
                  <span className="resident-dispute-card-detail"><b>Issue</b>{disputeIssueLabel(dispute.issue_type)}</span>
                  {dispute.summary && <span className="resident-issue-summary">{dispute.summary}</span>}
                  <span className="resident-dispute-card-date">Raised {formatMalaysiaDate(dispute.created_at)}</span>
                </button>
              ))}
            </div>

            <footer className="dispute-list-footer compact-table-footer compact-table-detached-footer">
              <span>Showing <strong>{firstRow}–{lastRow}</strong> of {pagination.total} issues</span>
              <nav aria-label="Issue pages">
                <button type="button" aria-label="Previous page" title="Previous page" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
                  <ChevronLeft size={16} />
                </button>
                <strong>{page}</strong>
                <button type="button" aria-label="Next page" title="Next page" disabled={page >= Number(pagination.total_pages || 1)} onClick={() => setPage((current) => current + 1)}>
                  <ChevronRight size={16} />
                </button>
              </nav>
            </footer>
          </>
        )}
      </section>
    </ProtectedLayout>
  );
}
