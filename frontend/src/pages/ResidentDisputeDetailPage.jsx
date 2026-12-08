import {
  AlertCircle,
  ArrowLeft,
  Check,
  FileImage,
  FileText,
  Hash,
  Info,
  Package,
  RefreshCw,
  Search,
  SquarePen
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { IssueAttachmentPreview } from "../components/IssueAttachmentPreview.jsx";
import { ParcelDetailsDialog } from "../components/ParcelDetailsDialog.jsx";
import { ResidentDisputeActions, ResidentDisputeConversation, ResidentDisputeEditor } from "../components/ResidentDisputeWorkspace.jsx";
import { ResidentIssueStatusBadge } from "../components/ResidentIssueStatusBadge.jsx";
import { Spinner } from "../components/Spinner.jsx";
import {
  getDispute,
  getDisputeEvidence,
  getDisputeHistory,
  getResidentParcelDetails
} from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { parcelRoomLabel } from "../utils/parcelRooms.js";
import { formatParcelTableDateTime } from "../utils/parcelTableDateTime.js";
import {
  disputeIssueLabel,
  residentIssueStatusLabel as disputeStatusLabel,
  formatMalaysiaDate
} from "../utils/disputes.js";

const PROGRESS_STEPS = ['Submitted', 'In Review', 'Closed'];
const PROGRESS_ICONS = [SquarePen, Search, Check];
const PROGRESS_TIMESTAMP = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short',
  hour: 'numeric', minute: '2-digit', hour12: true
});
const PHONE_LAYOUT = '(max-width: 767px), (max-width: 950px) and (max-height: 500px) and (hover: none) and (pointer: coarse)';

function subscribeToPhoneLayout(onChange) {
  const media = window.matchMedia(PHONE_LAYOUT);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const isPhoneLayout = () => window.matchMedia(PHONE_LAYOUT).matches;

function IssueProgressTime({ value }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const { day, month, hour, minute, dayPeriod } = Object.fromEntries(
    PROGRESS_TIMESTAMP.formatToParts(date).map(({ type, value }) => [type, value])
  );
  return <time dateTime={value}>
    <span>{day} {month},</span>{' '}<span>{hour}:{minute} {dayPeriod.toLowerCase()}</span>
  </time>;
}

function IssueProgress({ dispute, history }) {
  const current = disputeStatusLabel(dispute.status);
  const activeIndex = Math.max(0, PROGRESS_STEPS.indexOf(current));
  const transitionDate = label => history.find(event =>
    disputeStatusLabel(event.new_status) === label && disputeStatusLabel(event.previous_status) !== label
  )?.created_at;
  const dates = [dispute.created_at, transitionDate('In Review'), dispute.resolved_at || transitionDate('Closed')];
  return <section className="resident-issue-panel resident-issue-timeline" aria-label="Issue timeline">
    <ol key={activeIndex} className="resident-issue-progress" aria-label="Issue progress">
      {PROGRESS_STEPS.map((label, index) => {
        const date = index <= activeIndex ? dates[index] : null;
        const active = index === activeIndex;
        const Icon = PROGRESS_ICONS[index];
        return <li key={label} className={index < activeIndex ? 'is-complete' : undefined} aria-current={active ? 'step' : undefined}>
          <span className="resident-issue-progress-marker" aria-hidden="true"><Icon size={16} strokeWidth={1.8} /></span>
          <strong>{label}</strong>
          {date && <IssueProgressTime value={date} />}
        </li>;
      })}
    </ol>
  </section>;
}

function IssueReport({ dispute, photos }) {
  return <section className="resident-issue-panel resident-issue-report" aria-labelledby="resident-report-title">
    <h2 id="resident-report-title" className="resident-issue-icon-heading"><FileText size={20} aria-hidden="true" />Issue Details</h2>
    {dispute.summary && <strong className="resident-issue-report-summary">{dispute.summary}</strong>}
    <p className="resident-dispute-description">{dispute.description}</p>
    {photos.length > 0 && (
      <ul className="resident-issue-report-photos" aria-label="Report photos">
        {photos.map(photo => <li key={photo.evidence_id}>
          {photo.url ? <IssueAttachmentPreview photo={photo} /> : <span aria-label="Photo unavailable" role="img"><FileImage size={20} aria-hidden="true" /></span>}
        </li>)}
      </ul>
    )}
  </section>;
}

export function ResidentDisputeDetailPage({ disputeId }) {
  const objectUrlsRef = useRef([]);
  const editButtonRef = useRef(null);
  const isPhone = useSyncExternalStore(subscribeToPhoneLayout, isPhoneLayout);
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

  const issue = !isLoading && !error ? dispute : null;
  const parcel = issue?.parcel;
  const isEditing = editingIssueId === disputeId && issue?.dispute_id === disputeId && issue.status === 'OPEN';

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

  const layout = (
    <ProtectedLayout pageHeading={false}>
      <section className={'resident-dispute-detail-page animate-rise' + (isPhone ? '' : ' is-fit-viewport')}>
        <header className="workspace-page-heading resident-dispute-detail-header">
          <div className="resident-issue-heading-main">
            {!isPhone && <button className="issue-report-back-button" type="button" aria-label="Back to My Issues" title="Back to My Issues" onClick={() => navigate("/issues")}>
              <ArrowLeft size={21} aria-hidden="true" />
            </button>}
            <div className="resident-issue-heading-text">
              <div className="resident-dispute-title-line">
                <h1>{issue ? disputeIssueLabel(issue.issue_type) : 'Issue Details'}</h1>
                {issue && <ResidentIssueStatusBadge status={issue.status} />}
              </div>
              {issue && <div className="resident-issue-meta">
                <div className="resident-issue-meta-row">
                  <span><span><Hash size={14} aria-hidden="true" />Issue ID:</span><span className="resident-issue-reference">{issue.dispute_reference}</span></span>
                </div>
              </div>}
            </div>
          </div>
          {issue && <ResidentDisputeActions dispute={issue} editButtonRef={editButtonRef} onEdit={() => setEditingIssueId(disputeId)} />}
          {issue?.status === 'OPEN' && <div className="resident-issue-notice-row">
            <p className="resident-issue-edit-notice">
              <Info size={16} aria-hidden="true" />
              <span>You can edit or withdraw this issue until our team starts reviewing it.</span>
            </p>
          </div>}
        </header>

        {isLoading ? (
          <div className="disputes-state"><Spinner label="Loading issue..." /></div>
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
              <IssueProgress key={issue.dispute_id} dispute={issue} history={history} />
              <ResidentDisputeConversation key={issue.dispute_id} disputeId={issue.dispute_id} resolved={issue.status === 'RESOLVED'} />
            </div>
            <div className="resident-issue-column">
              <IssueReport dispute={issue} photos={evidenceImages} />
              {parcel && (parcel.parcel_id || issue.reported_tracking_number || issue.reported_courier_name || issue.reported_delivery_date) && (
                <section className="resident-issue-panel" aria-labelledby="resident-related-parcel-title">
                  <h2 id="resident-related-parcel-title" className="resident-issue-icon-heading"><Package size={20} aria-hidden="true" />Related Parcel</h2>
                  {parcelError && <p className="dispute-message error" role="alert">{parcelError}</p>}
                  <dl className="resident-related-parcel">
                    <div><dt>Tracking number</dt><dd>{parcel.parcel_id
                      ? <button type="button" className="resident-issue-parcel-link" onClick={viewParcel} disabled={parcelLoading} aria-busy={parcelLoading}>{parcel.tracking_number}</button>
                      : parcel.tracking_number}</dd></div>
                    <div><dt>Courier</dt><dd>{parcel.courier_name}</dd></div>
                    {parcel.parcel_id && <div><dt>Parcel room</dt><dd>{parcelRoomLabel(parcel)}</dd></div>}
                    {parcel.unit_full_code && <div><dt>Unit</dt><dd>{parcel.unit_full_code}</dd></div>}
                    {parcel.parcel_id && <div><dt>Parcel status</dt><dd>{parcel.status === 'COLLECTED' ? 'Collected' : 'Awaiting Collection'}</dd></div>}
                    {parcel.parcel_id && <div><dt>Registered</dt><dd>{formatParcelTableDateTime(parcel.created_at)}</dd></div>}
                    {issue.reported_delivery_date && <div><dt>Reported delivery</dt><dd>{formatMalaysiaDate(`${issue.reported_delivery_date.slice(0, 10)}T00:00:00+08:00`)}</dd></div>}
                    {parcel.collected_at && <div><dt>Collected</dt><dd>{formatParcelTableDateTime(parcel.collected_at)}</dd></div>}
                  </dl>
                </section>
              )}
            </div>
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
