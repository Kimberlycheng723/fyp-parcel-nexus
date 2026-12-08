import {
  ArrowRight,
  Building2,
  QrCode,
  Search,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from 'react-dom';
import { ModalBackdrop } from '../components/ModalBackdrop.jsx';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { ParcelDetailsDialog } from "../components/ParcelDetailsDialog.jsx";
import { AdminDashboardView, GuardIssues, OverviewRoomFilter, ParcelSummary } from "../components/AdminDashboardView.jsx";
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { DashboardGreeting } from "../components/DashboardStatus.jsx";
import { ParcelQuickActionArt } from '../components/ParcelQuickActionArt.jsx';
import { CollectionQrAnimation } from '../components/CollectionQrAnimation.jsx';
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { ParcelFilterDropdown } from '../components/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilterLayout, useMobileFilters } from '../components/MobileFilters.jsx';
import { ResidentAttention, ResidentNotice, ResidentParcelList } from '../components/ResidentParcelOverview.jsx';
import { useResidentCollectionResume } from '../components/ResidentCollectionResume.jsx';
import { Spinner } from "../components/Spinner.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import {
  apiRequest,
  createResidentCollection,
  cancelResidentCollection,
  getActiveCollectionVerifications,
  getResidentParcels,
  getResidentParcelDetails,
  getResidentParcelSummary
} from "../services/api.js";
import { clearResidentCollectionSession, getResidentCollectionSession, saveResidentCollectionSession, saveVerificationReference } from "../utils/collectionSession.js";
import { ACTIVE_VERIFICATION, formatCountdown, remainingSeconds, verificationProgress } from '../utils/collectionVerification.js';
import { navigate } from "../utils/navigation.js";


function numberValue(value) {
  return Number(value || 0);
}

function GuardDashboard() {
  const [filters, setFilters] = useState({ summary_room_id: '', priority_filter: 'MY_REVIEW' });
  const [applied, setApplied] = useState(null);
  const [revision, setRevision] = useState(0);
  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setIsLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ ...filters, period: 'today', priority_page: '1' });
        const data = await apiRequest('/dashboard/guard?' + params, { signal: controller.signal });
        if (!controller.signal.aborted) { setDashboard(data); setApplied(filters); }
      } catch (requestError) {
        if (!controller.signal.aborted) setError(requestError.message || 'Unable to load guard dashboard data.');
      } finally { if (!controller.signal.aborted) setIsLoading(false); }
    }
    load();
    return () => controller.abort();
  }, [filters, revision]);
  const pending = isLoading || !!error;

  return (
    <ProtectedLayout hideTopActions>
      <section className="dashboard-page guard-dashboard-page adm-operations animate-rise">
        <DashboardGreeting />
        {error && <div className="dashboard-error" role="alert">
          {error}
          <button type="button" className="adm-secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
        </div>}
        <section className="guard-quick-actions" aria-label="Parcel actions">
          <div className="guard-quick-action-grid" role="group" aria-label="Quick actions">
            <button className="guard-quick-card is-register" type="button" aria-labelledby="guard-register-title" aria-describedby="guard-register-description" onClick={() => navigate('/parcels/new')}>
              <span className="guard-quick-card-icon" aria-hidden="true">
                <ParcelQuickActionArt kind="register" />
              </span>
              <span className="guard-quick-card-copy">
                <span className="guard-quick-card-title" id="guard-register-title">Register New Parcel</span>
                <span className="guard-quick-card-description" id="guard-register-description">Register incoming parcels and assign them to residents.</span>
              </span>
              <span className="guard-quick-card-arrow" aria-hidden="true"><ArrowRight size={21} /></span>
            </button>
            <button className="guard-quick-card is-verify" type="button" aria-labelledby="guard-verify-title" aria-describedby="guard-verify-description" onClick={() => navigate('/verify-collection')}>
              <span className="guard-quick-card-icon" aria-hidden="true"><CollectionQrAnimation /></span>
              <span className="guard-quick-card-copy">
                <span className="guard-quick-card-title" id="guard-verify-title">Verify Collection</span>
                <span className="guard-quick-card-description" id="guard-verify-description">Scan a resident's QR code to start collection verification.</span>
              </span>
              <span className="guard-quick-card-arrow" aria-hidden="true"><ArrowRight size={21} /></span>
            </button>
          </div>
        </section>
        {dashboard ? <>
          <div className="guard-dashboard-toolbar">
            <div className="guard-dashboard-room-filter">
              <OverviewRoomFilter rooms={dashboard.rooms} value={filters.summary_room_id}
                onChange={value => setFilters(current => ({ ...current, summary_room_id: value }))} />
            </div>
          </div>
          <div className="guard-dashboard-layout is-stacked">
            <section className="guard-dashboard-summary" aria-label="Parcel metrics">
              <ParcelSummary summary={dashboard.parcel_summary} roomId={applied.summary_room_id} day={dashboard.today}
                busy={isLoading} disabled={pending} />
            </section>
            <GuardIssues disputes={dashboard.disputes} filter={applied.priority_filter} roomId={applied.summary_room_id}
              busy={isLoading} disabled={pending} onChanged={() => setRevision(value => value + 1)}
              onFilter={value => setFilters(current => ({ ...current, priority_filter: value }))} />
          </div>
        </> : isLoading && (
          <div className="dashboard-loading">
            <Spinner />
            <span>Loading guard dashboard...</span>
          </div>
        )}
      </section>
    </ProtectedLayout>
  );
}

function ResidentDashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [activeTab, setActiveTab] = useState("pending");
  const [roomId, setRoomId] = useState("");
  const [openFilter, setOpenFilter] = useState(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState('');
  const mobileLayout = useMobileFilterLayout();
  const effectiveSort = sort || (mobileLayout ? 'registered_desc' : '');
  const mobileFilters = useMobileFilters(roomId || sort === 'registered_asc');
  const [draftFilters, setDraftFilters] = useState({ room: '', sort: 'registered_desc' });
  const [search, setSearch] = useSearchQuery({ setPage });
  const [parcelData, setParcelData] = useState({ items: [], pagination: { page: 1, limit: 10, total: 0, total_pages: 0 } });
  const [qrSession, setQrSession] = useState(() => {
    const saved = getResidentCollectionSession();
    return saved?.resident_id === user.user_id && remainingSeconds(saved.collection?.expires_at) > 0 ? saved : null;
  });
  const [qrNow, setQrNow] = useState(Date.now());
  const [cancellingQr, setCancellingQr] = useState(false);
  const verification = useResidentCollectionResume(user.user_id);
  const scannedQr = verification.sessions.find(session => session.collection_id === qrSession?.collection?.collection_id);
  const activeVerification = scannedQr || verification.sessions[0];
  const progress = activeVerification ? verificationProgress(activeVerification) : null;
  const qrSeconds = remainingSeconds(qrSession?.collection?.expires_at, qrNow);
  const activeQr = Boolean(qrSession && qrSeconds > 0);
  const [selectedParcelIds, setSelectedParcelIds] = useState(() => qrSession?.parcel_ids || []);
  const [selectedRoomDetails, setSelectedRoomDetails] = useState(() => qrSession?.collection?.parcels || []);
  const [roomPickerOpen, setRoomPickerOpen] = useState(false);
  const [roomConflict, setRoomConflict] = useState(null);
  useEffect(() => {
    if (!scannedQr || !qrSession) return;
    const saved = getResidentCollectionSession();
    if (saved?.collection?.collection_id === scannedQr.collection_id) clearResidentCollectionSession();
    setSelectedParcelIds(current => current.filter(id => !qrSession.parcel_ids.includes(id)));
    setQrSession(null);
  }, [scannedQr, qrSession]);
  useEffect(() => {
    if (!qrSession) return;
    const timer = window.setInterval(() => setQrNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [qrSession]);
  const [isSummaryLoading, setIsSummaryLoading] = useState(true);
  const [isParcelsLoading, setIsParcelsLoading] = useState(true);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [error, setError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [parcelsError, setParcelsError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [detailsParcel, setDetailsParcel] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const detailsPendingRef = useRef(false);
  const generatingQrRef = useRef(false);
  const parcelRequestRef = useRef(0);
  const tabRefs = useRef([]);
  const parcelsSectionRef = useRef(null);

  async function viewParcel(parcel) {
    if (detailsPendingRef.current) return;
    detailsPendingRef.current = true;
    setDetailsLoading(true);
    setDetailsError("");
    try {
      const data = await getResidentParcelDetails(parcel.parcel_id);
      setDetailsParcel(data.parcel);
    } catch (requestError) {
      setDetailsError(requestError.message || "Unable to load parcel details. Please try again.");
    } finally {
      detailsPendingRef.current = false;
      setDetailsLoading(false);
    }
  }

  async function loadSummary() {
    setIsSummaryLoading(true);
    setSummaryError("");

    try {
      const data = await getResidentParcelSummary();
      setSummary(data);
    } catch (requestError) {
      setSummaryError(requestError.message || "Unable to load your parcel summary.");
    } finally {
      setIsSummaryLoading(false);
    }
  }

  async function loadParcels({ signal } = {}) {
    const request = ++parcelRequestRef.current;
    setIsParcelsLoading(true);
    setParcelsError("");

    try {
      const data = await getResidentParcels({
        tab: activeTab,
        search: debouncedSearch,
        page,
        limit: pageSize,
        parcelRoomId: roomId,
        sort: effectiveSort
      }, { signal });
      if (request === parcelRequestRef.current && !signal?.aborted) setParcelData(data);
    } catch (requestError) {
      if (request === parcelRequestRef.current && !signal?.aborted) setParcelsError(requestError.message || "Unable to load your parcels.");
    } finally {
      if (request === parcelRequestRef.current && !signal?.aborted) setIsParcelsLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    loadParcels({ signal: controller.signal });
    return () => controller.abort();
  }, [activeTab, debouncedSearch, page, roomId, pageSize, effectiveSort]);

  useEffect(() => {
  }, [activeTab, debouncedSearch, roomId, pageSize, sort]);

  useEffect(() => {
    if (!toastMessage) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToastMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  function toggleRegisteredSort() {
    setSort(current => current === 'registered_desc' ? 'registered_asc' : 'registered_desc');
    setPage(1);
  }

  function handleTabChange(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  function reviewWaitingParcels(room = '') {
    setActiveTab('pending'); setRoomId(room); setSearch(''); setDebouncedSearch(''); setSort(''); setPage(1);
    window.requestAnimationFrame(() => {
      parcelsSectionRef.current?.focus({ preventScroll: true });
      parcelsSectionRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  }

  function handleTabKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
    handleTabChange(next === 0 ? 'pending' : 'history');
    tabRefs.current[next]?.focus();
  }

  function rememberSelectedRooms(parcels) {
    setSelectedRoomDetails(current => {
      const details = new Map(current.map(parcel => [parcel.parcel_id, parcel]));
      parcels.forEach(parcel => details.set(parcel.parcel_id, parcel));
      return [...details.values()];
    });
  }

  async function handleGenerateQr(parcelIds) {
    const saved = getResidentCollectionSession();
    if (saved?.resident_id === user.user_id && remainingSeconds(saved.collection?.expires_at) > 0) {
      navigate('/parcel-collection');
      return;
    }
    if (generatingQrRef.current || !parcelIds.length) {
      return;
    }

    generatingQrRef.current = true; setIsGeneratingQr(true);
    setError("");

    try {
      const { verification_sessions: activeSessions = [] } = await getActiveCollectionVerifications();
      const active = activeSessions.find(item => item.status === ACTIVE_VERIFICATION && remainingSeconds(item.expires_at) > 0);
      if (active) {
        clearResidentCollectionSession(); saveVerificationReference(active, user.user_id);
        navigate('/parcel-collection'); return;
      }
      const response = await createResidentCollection(parcelIds);
      saveResidentCollectionSession({
        resident_id: user.user_id,
        collection: response.collection,
        parcel_ids: response.collection.parcels.map(parcel => parcel.parcel_id),
        unit: summary?.unit || null
      });
      setRoomPickerOpen(false);
      navigate("/parcel-collection");
    } catch (requestError) {
      setError(requestError.message || "Unable to generate a collection QR code.");

      if (requestError.status === 404 || requestError.status === 409) {
        await Promise.all([loadSummary(), loadParcels()]);
      }
    } finally {
      generatingQrRef.current = false; setIsGeneratingQr(false);
    }
  }

  async function handleCancelQr() {
    if (!qrSession || cancellingQr) return;
    setCancellingQr(true); setError('');
    try {
      await cancelResidentCollection(qrSession.collection.collection_id);
      clearResidentCollectionSession(); setQrSession(null);
    } catch (failure) { setError(failure.message || 'Unable to cancel the QR session.'); }
    finally { setCancellingQr(false); }
  }

  const residentProfile = summary?.unit
    ? {
        ...user,
        unit: {
          full_unit_code: summary.unit.unit_full_code
        }
      }
    : user;
  const pendingCount = numberValue(summary?.summary?.pending_collection) + numberValue(summary?.summary?.overdue_parcels);
  const historyCount = numberValue(summary?.summary?.collected_parcels);
  const pagination = parcelData.pagination || {};
  const currentPage = numberValue(pagination.page || page);
  const roomOptions = [{ value: '', label: 'All' }, ...(summary?.parcel_rooms || []).map(room => ({
    value: room.id || 'unassigned', label: room.name
  }))];
  const selectedRooms = new Map();
  const visibleById = new Map((parcelData.items || []).map(parcel => [parcel.parcel_id, parcel]));
  for (const parcel of selectedRoomDetails) {
    if (!selectedParcelIds.includes(parcel.parcel_id)) continue;
    const latest = visibleById.get(parcel.parcel_id) || parcel;
    const key = latest.parcel_room_id ?? null;
    if (!selectedRooms.has(key)) {
      selectedRooms.set(key, {
        name: (latest.parcel_room_name || roomOptions.find(room => room.value === key)?.label || 'Unassigned').replace(/^Parcel /i, ''),
        ids: []
      });
    }
    selectedRooms.get(key).ids.push(parcel.parcel_id);
  }
  const roomChoices = [...selectedRooms.values()].sort((a, b) => a.name.localeCompare(b.name));
  function cancelRoomChoice() {
    setSelectedParcelIds([]);
    setRoomPickerOpen(false);
  }

  return (
    <ProtectedLayout profile={residentProfile} hideTopActions bottomBar={(activeVerification || activeQr || !!selectedParcelIds.length) && (
      <div className="resident-collection-bar" role="group" aria-label="Parcel collection actions">
        {activeVerification ? <>
          <div className="resident-active-qr-label" aria-live="polite"><QrCode size={20} aria-hidden="true" /><div><span>Parcel verification in progress</span><small>{progress.verified} of {progress.total} parcels verified</small></div></div>
          <div><button type="button" className="primary" onClick={() => verification.resume(activeVerification)}>Resume verification<ArrowRight size={16} aria-hidden="true" /></button></div>
        </> : activeQr ? <>
          <div className="resident-active-qr-label"><QrCode size={20} aria-hidden="true" /><div><span>You have an active QR code</span><small>Expires in {formatCountdown(qrSeconds)}</small></div></div>
          <div><button type="button" disabled={cancellingQr} onClick={handleCancelQr}>{cancellingQr ? 'Cancelling...' : 'Cancel QR session'}</button>
            <button type="button" className="primary" onClick={() => navigate('/parcel-collection')}>Continue collection</button></div>
        </> : <><div aria-live="polite"><strong>{selectedParcelIds.length}</strong><span>{selectedParcelIds.length === 1 ? 'parcel selected' : 'parcels selected'}</span></div>
        <div><button type="button" onClick={() => setSelectedParcelIds([])}>Clear</button>
          <button type="button" className="primary" disabled={isGeneratingQr} onClick={() => roomChoices.length > 1 ? setRoomPickerOpen(true) : handleGenerateQr(selectedParcelIds)}><QrCode size={16} aria-hidden="true" />{isGeneratingQr ? 'Generating...' : 'Generate QR Code'}</button></div></>}
      </div>
    )}>
      <section className="dashboard-page resident-dashboard-page animate-rise">
        {roomPickerOpen && createPortal(<ModalBackdrop className="issue-handler-confirm-backdrop workspace-theme-surface is-page-level" onClose={cancelRoomChoice} disabled={isGeneratingQr}>
          <section className="issue-handler-confirm resident-room-picker resident-room-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="collection-room-title" aria-describedby="collection-room-description">
            <header><h2 id="collection-room-title">Choose a parcel room</h2></header>
            <p id="collection-room-description">Your parcels are in {roomChoices.length} rooms. Which would you like to collect first?</p>
            <div className="resident-room-picker-actions">{roomChoices.map(room => <button key={room.ids[0]} type="button" disabled={isGeneratingQr} onClick={() => {
              setSelectedParcelIds(room.ids);
              setRoomPickerOpen(false);
              setError('');
            }}><span className="resident-room-choice-art" aria-hidden="true" /><span className="resident-room-choice-copy"><b>{room.name === 'Unassigned' ? room.name : `Parcel ${room.name}`}</b> · {room.ids.length} {room.ids.length === 1 ? 'parcel' : 'parcels'}</span><span className="resident-room-choice-indicator" aria-hidden="true" /></button>)}</div>
            <button type="button" className="resident-room-picker-cancel" onClick={cancelRoomChoice}>Cancel</button>
            {error && <p role="alert">{error}</p>}
          </section>
        </ModalBackdrop>, document.body)}
        {roomConflict && createPortal(<ModalBackdrop className="issue-handler-confirm-backdrop workspace-theme-surface is-page-level" onClose={() => setRoomConflict(null)}>
          <section className="issue-handler-confirm resident-room-picker resident-room-conflict-dialog" role="alertdialog" aria-modal="true" aria-labelledby="collection-conflict-title" aria-describedby="collection-conflict-description">
            <button type="button" className="resident-room-conflict-close" aria-label="Close room message" onClick={() => setRoomConflict(null)}><X size={22} aria-hidden="true" /></button>
            <h2 id="collection-conflict-title">This parcel is in Parcel {roomConflict.next}</h2>
            <p id="collection-conflict-description">You’ve selected parcels from {roomConflict.current}. Please collect those first, then generate another QR code for {roomConflict.next}.</p>
            <button type="button" className="resident-room-conflict-confirm" onClick={() => setRoomConflict(null)}>OK</button>
          </section>
        </ModalBackdrop>, document.body)}
        <DashboardGreeting trailing={null} />
        {verification.error && <div className="resident-collection-resume-error"><p role="alert">{verification.error}</p><button className="secondary-button" type="button" disabled={verification.checking} onClick={verification.refresh}>Retry</button></div>}

        {toastMessage && (
          <div className="dashboard-toast success" role="status">
            {toastMessage}
          </div>
        )}

        {error && <ResidentNotice title="Collection couldn't be started" message={error} />}
        {summaryError && <ResidentNotice title="Parcel overview unavailable" message={summaryError} onRetry={loadSummary} busy={isSummaryLoading} />}

        {isSummaryLoading && !summary ? (
          <div className="dashboard-loading">
            <Spinner />
            <span>Loading your parcel dashboard...</span>
          </div>
        ) : (
          <>
            {summary && <ResidentAttention summary={summary} onReview={reviewWaitingParcels} />}

            <section className="resident-parcels-section" ref={parcelsSectionRef} tabIndex={-1} aria-label="My Parcels">
              <div className="resident-tabs" role="tablist" aria-label="Resident parcel tabs">
                <button
                  className={activeTab === "pending" ? "active" : ""}
                  type="button"
                  ref={node => { tabRefs.current[0] = node; }} role="tab" id="resident-tab-pending"
                  aria-selected={activeTab === 'pending'} aria-controls="resident-parcel-results" tabIndex={activeTab === 'pending' ? 0 : -1}
                  onKeyDown={event => handleTabKey(event, 0)}
                  onClick={() => handleTabChange("pending")}
                >
                  Pending
                  <span>{pendingCount}</span>
                </button>
                <button
                  className={activeTab === "history" ? "active" : ""}
                  type="button"
                  ref={node => { tabRefs.current[1] = node; }} role="tab" id="resident-tab-history"
                  aria-selected={activeTab === 'history'} aria-controls="resident-parcel-results" tabIndex={activeTab === 'history' ? 0 : -1}
                  onKeyDown={event => handleTabKey(event, 1)}
                  onClick={() => handleTabChange("history")}
                >
                  History
                  <span>{historyCount}</span>
                </button>
              </div>

              <section className="parcel-management-toolbar resident-parcel-toolbar" aria-label="Parcel search and filters">
              <div className="parcel-management-search">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search my parcels"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by tracking number or courier"
                />
                <MobileFilterToggle {...mobileFilters.toggle} onToggle={() => {
                  setOpenFilter(null);
                  setDraftFilters({ room: roomId, sort: effectiveSort });
                  mobileFilters.toggle.onToggle();
                }} />
              </div>
              <MobileFilterPanel {...mobileFilters.panel} desktopContent={<div className="parcel-filter-controls">
                <ParcelFilterDropdown id="room" icon={Building2} label="Room:" ariaLabel="Parcel Room" options={roomOptions}
                  value={roomId} openFilter={openFilter} setOpenFilter={setOpenFilter} onChange={value => { setRoomId(value); setPage(1); }} />
                {(search.trim() || roomId || sort) && <button className="parcel-reset-button" type="button" aria-label="Clear filters" title="Clear filters"
                  onClick={() => { setSearch(''); setRoomId(''); setSort(''); setPage(1); setOpenFilter(null); }}>
                  <X size={16} aria-hidden="true" />
                </button>}
              </div>} actionLabel="Show results" onReset={() => setDraftFilters({ room: '', sort: 'registered_desc' })}
                onApply={() => {
                  setRoomId(draftFilters.room); setSort(draftFilters.sort === 'registered_desc' ? '' : draftFilters.sort); setPage(1);
                  mobileFilters.panel.onClose();
                }}>
                <div className="resident-filter-options">
                  <ParcelFilterDropdown id="resident-mobile-room" icon={Building2} label="Room:" options={roomOptions} value={draftFilters.room}
                    onChange={room => setDraftFilters(current => ({ ...current, room }))} />
                  <MobileSortOptions legend="Sort by registered date" value={draftFilters.sort}
                    options={[{ value: 'registered_desc', label: 'Newest first' }, { value: 'registered_asc', label: 'Oldest first' }]}
                    onChange={sort => setDraftFilters(current => ({ ...current, sort }))} />
                </div>
              </MobileFilterPanel>
              </section>

              <div id="resident-parcel-results" role="tabpanel" aria-labelledby={`resident-tab-${activeTab}`} aria-busy={isParcelsLoading} tabIndex={0}>
              {parcelsError ? <ResidentNotice title="Parcels couldn't be loaded" message={parcelsError} onRetry={() => loadParcels()} busy={isParcelsLoading} /> : <ResidentParcelList
                tab={activeTab}
                parcels={parcelData.items || []}
                selectedParcelIds={selectedParcelIds}
                selectionLocked={Boolean(activeVerification) || activeQr || isGeneratingQr}
                onToggleParcel={id => {
                  if (activeVerification || activeQr || isGeneratingQr) return;
                  const parcel = visibleById.get(id);
                  if (!selectedParcelIds.includes(id) && parcel && selectedParcelIds.length) {
                    const selected = selectedRoomDetails.find(item => selectedParcelIds.includes(item.parcel_id));
                    const current = selected && (visibleById.get(selected.parcel_id) || selected);
                    if (current && (current.parcel_room_id ?? null) !== (parcel.parcel_room_id ?? null)) {
                      setRoomConflict({
                        current: (current.parcel_room_name || 'Unassigned').replace(/^Parcel /i, ''),
                        next: (parcel.parcel_room_name || 'Unassigned').replace(/^Parcel /i, '')
                      });
                      return;
                    }
                  }
                  if (parcel) rememberSelectedRooms([parcel]);
                  setSelectedParcelIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
                }}
                onToggleAllVisible={() => {
                  if (activeVerification || activeQr || isGeneratingQr) return;
                  rememberSelectedRooms(parcelData.items || []);
                  const ids = (parcelData.items || []).map(parcel => parcel.parcel_id);
                  const next = ids.every(id => selectedParcelIds.includes(id)) ? selectedParcelIds.filter(id => !ids.includes(id)) : [...new Set([...selectedParcelIds, ...ids])];
                  const known = new Map([...selectedRoomDetails, ...(parcelData.items || [])].map(parcel => [parcel.parcel_id, parcel]));
                  setSelectedParcelIds(next);
                  setRoomPickerOpen(new Set(next.map(id => known.get(id)?.parcel_room_id ?? null)).size > 1);
                }}
                isLoading={isParcelsLoading}
                search={debouncedSearch}
                roomId={roomId}
                onView={viewParcel}
                detailsLoading={detailsLoading}
                sort={effectiveSort}
                onSort={toggleRegisteredSort}
              />}
              {!parcelsError && <CompactTablePagination pagination={pagination} shown={parcelData.items?.length || 0}
                page={currentPage} pageSize={pageSize} loading={isParcelsLoading} pageSizes={[10, 20, 30, 50]}
                onPage={setPage} onPageSize={size => { setPageSize(size); setPage(1); }}
                label="Parcel pages" className="compact-table-detached-footer" />}
              {detailsLoading && <p role="status" className="resident-detail-status">Loading parcel details...</p>}
              {detailsError && <ResidentNotice title="Parcel details unavailable" message={detailsError} />}
              </div>
            </section>

          </>
        )}
      </section>
      {detailsParcel && <ParcelDetailsDialog resident parcel={detailsParcel} onClose={() => setDetailsParcel(null)} />}
    </ProtectedLayout>
  );
}

export function DashboardPage() {
  const { user } = useAuth();

  if (user?.role === "GUARD") {
    return <GuardDashboard />;
  }

  if (user?.role === "RESIDENT") {
    return <ResidentDashboard />;
  }

  if (user?.role !== "ADMIN") {
    return (
      <ProtectedLayout>
        <section className="dashboard-page">
          <div className="access-denied-card animate-rise">
            <h1>Dashboard not available</h1>
            <p>This dashboard is not available for your current role.</p>
            <button className="dark-action-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to profile
            </button>
          </div>
        </section>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout dashboardVariant>
      <AdminDashboardView />
    </ProtectedLayout>
  );
}
