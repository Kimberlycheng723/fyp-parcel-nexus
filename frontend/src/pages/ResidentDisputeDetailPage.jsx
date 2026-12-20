import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { MissingPhoto } from '../components/common/MissingPhoto.jsx';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ClipboardList,
  Info,
  Package,
  RefreshCw,
  Search,
  SquarePen,
  X
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePhoneLayout } from '../hooks/usePhoneLayout.js';

import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import { IssueAttachmentPreview } from "../components/issues/IssueAttachmentPreview.jsx";
import { ParcelDetailsDialog } from "../components/parcels/ParcelDetailsDialog.jsx";
import { parcelDetailStatusLabel } from "../components/parcels/ParcelDetailSections.jsx";
import { ResidentDisputeActions, ResidentDisputeConversation, ResidentDisputeEditor } from "../components/issues/ResidentDisputeWorkspace.jsx";
import { ResidentIssueStatusBadge } from "../components/issues/ResidentIssueStatusBadge.jsx";
import {
  getDispute,
  getDisputeEvidence,
  getDisputeHistory,
  getResidentParcelDetails
} from "../services/api.js";
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { navigate } from "../utils/navigation.js";
import { parcelRoomLabel } from "../utils/parcelRooms.js";
import { formatParcelTableDateTime } from "../utils/parcelTableDateTime.js";
import {
  disputeIssueLabel,
  formatMalaysiaDate
} from "../utils/disputes.js";

const PROGRESS_STEPS = ['Submitted', 'In Review', 'Closed'];
const PROGRESS_STATUS = { OPEN: 0, IN_REVIEW_GUARD: 1, ESCALATED: 1, IN_REVIEW_ADMIN: 1, RESOLVED: 2 };
const PROGRESS_ICONS = [SquarePen, Search, Check];
const PROGRESS_TIMESTAMP = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function progressDateParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(
    PROGRESS_TIMESTAMP.formatToParts(date).map(({ type, value }) => [type, value])
  );
}

function IssueProgressTime({ value, parts: { day, month, year, hour, minute }, showYear }) {
  return <time dateTime={value}>
    <span>{day} {month}{showYear ? ` ${year}` : ''}</span>{' \u00b7 '}<span>{hour}:{minute}</span>
  </time>;
}

function IssueProgress({ dispute, history }) {
  const timelineRef = useRef(null);
  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    const layout = timeline.closest('.resident-dispute-detail-grid');
    const syncHeight = () => layout.style.setProperty('--issue-timeline-height', `${timeline.offsetHeight}px`);
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(timeline, { box: 'border-box' });
    return () => {
      observer.disconnect();
      layout.style.removeProperty('--issue-timeline-height');
    };
  }, []);
  const activeIndex = PROGRESS_STATUS[dispute.status] ?? 0;
  const transitionDate = step => history.reduce((first, event) => {
    if (PROGRESS_STATUS[event.new_status] !== step || PROGRESS_STATUS[event.previous_status] === step) return first;
    return !first || Date.parse(event.created_at) < Date.parse(first) ? event.created_at : first;
  }, null);
  const dates = [dispute.created_at, transitionDate(1), dispute.resolved_at || transitionDate(2)];
  const dateParts = dates.map((date, index) => date && index <= activeIndex ? progressDateParts(date) : null);
  const showYear = new Set(dateParts.filter(Boolean).map(({ year }) => year)).size > 1;
  return <section ref={timelineRef} className="resident-issue-panel resident-issue-timeline" aria-label="Issue timeline">
    <ol key={activeIndex} className="resident-issue-progress" aria-label="Issue progress">
      {PROGRESS_STEPS.map((label, index) => {
        const active = index === activeIndex;
        const Icon = PROGRESS_ICONS[index];
        return <li key={label} className={index < activeIndex ? 'is-complete' : undefined} aria-current={active ? 'step' : undefined}>
          <span className="resident-issue-progress-marker" aria-hidden="true"><Icon size={16} strokeWidth={1.8} /></span>
          <strong>{label}</strong>
          {dateParts[index] && <IssueProgressTime value={dates[index]} parts={dateParts[index]} showYear={showYear} />}
        </li>;
      })}
    </ol>
  </section>;
}

function IssueReport({ dispute, photos }) {
  return <section className="resident-issue-panel resident-issue-report" aria-labelledby="resident-report-title">
    <h2 id="resident-report-title" className="resident-issue-icon-heading"><ClipboardList size={20} aria-hidden="true" />Issue Description</h2>
    {dispute.summary && <strong className="resident-issue-report-summary">{dispute.summary}</strong>}
    <p className="resident-dispute-description">{dispute.description}</p>
    {photos.length > 0 && (
      <ul className="resident-issue-report-photos" aria-label="Report photos">
        {photos.map(photo => <li key={photo.evidence_id}>
          {photo.url ? <IssueAttachmentPreview photo={photo} /> : <span aria-label="Photo unavailable" role="img"><MissingPhoto /></span>}
        </li>)}
      </ul>
    )}
  </section>;
}

function ParcelIssueDetailRow({ label, children }) {
  return <div className="parcel-detail-row"><dt>{label}:</dt><dd>{children}</dd></div>;
}

export function ResidentDisputeDetailPage({ disputeId }) {
  const objectUrlsRef = useRef([]);
  const editButtonRef = useRef(null);
  const isPhone = usePhoneLayout();
  const headerRef = useRef(null);
  useLayoutEffect(() => {
    if (!isPhone) return;
    const header = headerRef.current;
    const page = header.parentElement;
    const syncHeight = () => page.style.setProperty('--issue-mobile-header-height', `${header.offsetHeight}px`);
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(header, { box: 'border-box' });
    return () => {
      observer.disconnect();
      page.style.removeProperty('--issue-mobile-header-height');
    };
  }, [isPhone]);
  const [editingIssueId, setEditingIssueId] = useState(null);
  const [dispute, setDispute] = useState(null);
  const [history, setHistory] = useState([]);
  const [evidenceImages, setEvidenceImages] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [parcelPreview, setParcelPreview] = useState(null);
  const [parcelLoading, setParcelLoading] = useState(false);
  const [parcelError, setParcelError] = useState('');

  const clearObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  }, []);

  const loadDispute = useCallback(async () => {
    setIsLoading(true);
    setError("");
    clearObjectUrls();

    try {
      const [detailData, historyData] = await Promise.all([
        getDispute(disputeId),
        getDisputeHistory(disputeId)
      ]);
      const currentDispute = detailData.dispute;
      const evidence = currentDispute?.evidence || [];
      const loadedEvidence = await Promise.all(evidence.map(async (item) => {
        try {
          const result = await getDisputeEvidence(disputeId, item.evidence_id);
          const url = URL.createObjectURL(result.blob);
          objectUrlsRef.current.push(url);
          return { ...item, url, unavailable: false };
        } catch (requestError) {
          return { ...item, url: "", unavailable: true };
        }
      }));

      setDispute(currentDispute);
      setHistory(historyData.history || []);
      setEvidenceImages(loadedEvidence);
    } catch (requestError) {
      setError(requestError.status === 404
        ? "This issue was not found or does not belong to your account."
        : requestError.message || "Unable to load this issue.");
    } finally {
      setIsLoading(false);
    }
  }, [clearObjectUrls, disputeId]);

  useEffect(() => {
    void loadDispute();
    return clearObjectUrls;
  }, [clearObjectUrls, loadDispute]);

  const showingIssue = !isLoading && dispute?.dispute_id === disputeId;
  useEffect(() => {
    if (!showingIssue) return;
    const socket = acquireRealtimeSocket();
    let controller;
    const refreshStatus = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const [detail, activity] = await Promise.all([
          getDispute(disputeId, { signal: request.signal }),
          getDisputeHistory(disputeId, { signal: request.signal })
        ]);
        if (!request.signal.aborted) {
          setDispute(detail.dispute);
          setHistory(activity.history || []);
        }
      } catch { /* Keep the open issue visible if the background request fails. */ }
    };
    const changed = event => {
      if (event.dispute_id === disputeId && event.action === 'STATUS_CHANGED') void refreshStatus();
    };
    socket.on('dispute:changed', changed);
    socket.on('connect', refreshStatus);
    if (socket.connected) void refreshStatus();
    return () => {
      controller?.abort();
      socket.off('dispute:changed', changed);
      socket.off('connect', refreshStatus);
      releaseRealtimeSocket();
    };
  }, [disputeId, showingIssue]);

  const issue = !isLoading && !error ? dispute : null;
  const parcel = issue?.parcel;
  const isEditing = editingIssueId === disputeId && issue?.dispute_id === disputeId && issue.status === 'OPEN';

  function returnToIssues() {
    if (window.history.state?.fromResidentIssues) window.history.back();
    else navigate('/issues');
  }

  function closeEdit() {
    setEditingIssueId(null);
    if (isPhone) requestAnimationFrame(() => editButtonRef.current?.focus({ preventScroll: true }));
  }

  async function viewParcel() {
    if (!parcel?.parcel_id || parcelLoading) return;
    setParcelLoading(true);
    setParcelError('');
    try {
      const data = await getResidentParcelDetails(parcel.parcel_id);
      setParcelPreview(data.parcel);
    } catch (requestError) {
      setParcelError(requestError.message || 'Unable to open this parcel.');
    } finally {
      setParcelLoading(false);
    }
  }

  const issueActions = issue && <ResidentDisputeActions dispute={issue} editButtonRef={editButtonRef} onEdit={() => setEditingIssueId(disputeId)} />;
  const editNotice = issue?.status === 'OPEN' && <div className="resident-issue-notice-row">
    <p className="resident-issue-edit-notice">
      <Info size={16} aria-hidden="true" />
      <span>You can edit or withdraw this issue until our team starts reviewing it.</span>
    </p>
  </div>;
  const progress = issue && <IssueProgress key={`${issue.dispute_id}-progress`} dispute={issue} history={history} />;
  const conversation = issue && <ResidentDisputeConversation key={`${issue.dispute_id}-conversation`} disputeId={issue.dispute_id} resolved={issue.status === 'RESOLVED'} />;
  const report = issue && <IssueReport dispute={issue} photos={evidenceImages} />;
  const parcelDetails = issue && parcel && (parcel.parcel_id || issue.reported_tracking_number || issue.reported_courier_name || issue.reported_delivery_date) ? (
    <section className="resident-issue-panel" aria-labelledby="resident-related-parcel-title">
      <h2 id="resident-related-parcel-title" className="resident-issue-icon-heading"><Package size={20} aria-hidden="true" />Parcel Details</h2>
      {parcelError && <p className="dispute-message error" role="alert">{parcelError}</p>}
      <dl className="resident-related-parcel">
        <ParcelIssueDetailRow label="Tracking number">{parcel.parcel_id
          ? <button type="button" className="resident-issue-parcel-link" onClick={viewParcel} disabled={parcelLoading} aria-busy={parcelLoading}>{parcel.tracking_number}</button>
          : parcel.tracking_number}</ParcelIssueDetailRow>
        <ParcelIssueDetailRow label="Courier">{parcel.courier_name}</ParcelIssueDetailRow>
        {parcel.parcel_id && <ParcelIssueDetailRow label="Parcel room">{parcelRoomLabel(parcel)}</ParcelIssueDetailRow>}
        {parcel.parcel_id && <ParcelIssueDetailRow label="Status">{parcelDetailStatusLabel(parcel, true)}</ParcelIssueDetailRow>}
        {parcel.parcel_id && <ParcelIssueDetailRow label="Registered">{formatParcelTableDateTime(parcel.created_at)}</ParcelIssueDetailRow>}
        {issue.reported_delivery_date && <ParcelIssueDetailRow label="Reported delivery">{formatMalaysiaDate(`${issue.reported_delivery_date.slice(0, 10)}T00:00:00+08:00`)}</ParcelIssueDetailRow>}
        {parcel.collected_at && <ParcelIssueDetailRow label="Collected">{formatParcelTableDateTime(parcel.collected_at)}</ParcelIssueDetailRow>}
      </dl>
    </section>
  ) : null;
  const layout = (
    <ProtectedLayout pageHeading={false} showTopBar={!isPhone}>
      <section className={'resident-dispute-detail-page' + (isPhone ? ' is-phone-detail' : ' animate-rise is-fit-viewport')}>
        <header ref={headerRef} className="workspace-page-heading resident-dispute-detail-header">
          <div className="resident-issue-heading-main">
            {!isPhone && <button className="issue-report-back-button" type="button" aria-label="Back to My Issues" title="Back to My Issues" onClick={returnToIssues}>
              <ArrowLeft size={20} aria-hidden="true" />
            </button>}
            <div className="resident-issue-heading-text">
              <div className="resident-dispute-title-line">
                <h1>{issue ? disputeIssueLabel(issue.issue_type) : 'Issue Details'}</h1>
                {issue && <ResidentIssueStatusBadge status={issue.status} />}
              </div>
              {issue && <div className="resident-issue-meta">
                <div className="resident-issue-meta-row">
                  <span><span>Issue ID:</span><span className="resident-issue-reference">{issue.dispute_reference}</span></span>
                </div>
              </div>}
            </div>
          </div>
          {isPhone && <button className="issue-detail-close" type="button" aria-label="Close issue details" onClick={returnToIssues}><X size={19} aria-hidden="true" /></button>}
          {!isPhone && issueActions}
          {!isPhone && editNotice}
        </header>

        {isLoading ? (
          <div className="disputes-state"><LoadingSkeleton label="Loading issue" /></div>
        ) : error ? (
          <div className="disputes-state empty">
            <AlertCircle size={25} />
            <strong>Unable to open issue</strong>
            <span>{error}</span>
            <button className="dispute-secondary-button" type="button" onClick={loadDispute}><RefreshCw size={15} /> Retry</button>
          </div>
        ) : issue ? (
          <div className="resident-dispute-detail-grid">
            <div className="resident-issue-column">
              {isPhone && issue.status === 'OPEN' && <div className="resident-issue-mobile-actions">{issueActions}{editNotice}</div>}
              {progress}{conversation}
            </div>
            <div className="resident-issue-column">{report}{parcelDetails}</div>
          </div>
        ) : null}
        {parcelPreview?.parcel_id === parcel?.parcel_id && parcelPreview && <ParcelDetailsDialog resident parcel={parcelPreview} onClose={() => setParcelPreview(null)} />}
      </section>
    </ProtectedLayout>
  );

  return <>
    <div className="resident-issue-detail-shell" hidden={isEditing && isPhone}>{layout}</div>
    {isEditing && <ResidentDisputeEditor dispute={issue} evidenceImages={evidenceImages} onClose={closeEdit} onUpdated={loadDispute} fullPage={isPhone} />}
  </>;
}
