import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Download,
  FileText,
  Package,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Users,
  UserCheck,
  Home,
  ListFilter,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { ParcelDetailsDialog } from "../components/ParcelDetailsDialog.jsx";
import { AdminDashboardView, DisputeActions, ParcelSummary } from "../components/AdminDashboardView.jsx";
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { DashboardGreeting } from "../components/DashboardStatus.jsx";
import { ParcelQuickActionArt } from '../components/ParcelQuickActionArt.jsx';
import { CollectionQrAnimation } from '../components/CollectionQrAnimation.jsx';
import { ResidentAttention, ResidentNotice, ResidentParcelList } from '../components/ResidentParcelOverview.jsx';
import { ResidentCollectionResume } from '../components/ResidentCollectionResume.jsx';
import { Spinner } from "../components/Spinner.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import {
  apiDownload,
  apiRequest,
  createResidentCollection,
  getActiveCollectionVerifications,
  getResidentParcels,
  getResidentParcelDetails,
  getResidentParcelSummary,
  getParcelRooms
} from "../services/api.js";
import { clearResidentCollectionSession, saveResidentCollectionSession, saveVerificationReference } from "../utils/collectionSession.js";
import { ACTIVE_VERIFICATION, remainingSeconds } from '../utils/collectionVerification.js';
import { navigate } from "../utils/navigation.js";
import { adminRangeLabel, malaysiaToday } from "../utils/adminDashboard.js";

const PERIODS = [
  { label: "Day", value: "day" },
  { label: "Week", value: "week" },
  { label: "Month", value: "month" }
];

const REPORT_TYPES = [
  {
    label: "Dashboard Summary Report",
    value: "dashboard_summary",
    description: "Summary of dashboard cards, parcel trend, and status distribution."
  },
  {
    label: "Parcel Records Report",
    value: "parcel_records",
    description: "Parcel records registered in the selected period."
  }
];

const REPORT_FORMATS = [
  { label: "CSV", value: "csv" },
  { label: "PDF", value: "pdf" }
];

const STATUS_COLORS = {
  "Pending Collection": "#f0a51a",
  Overdue: "#d64545",
  Collected: "#2ca866"
};

function formatDate(value) {
  const date = value ? new Date(value) : new Date();

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date);
}

function getLocalDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseLocalDateInput(value) {
  if (!value) {
    return null;
  }

  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDaysToDate(value, days) {
  const date = parseLocalDateInput(value);

  if (!date) {
    return null;
  }

  date.setDate(date.getDate() + days);
  return date;
}

function addMonthsToDate(value, months) {
  const date = parseLocalDateInput(value);

  if (!date) {
    return null;
  }

  const day = date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

function formatShortDate(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date);
}

function formatCompactDate(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date);
}

function formatChartRangeLabel(period, startDate) {
  const start = parseLocalDateInput(startDate);

  if (!start) {
    return "Showing selected range";
  }

  if (period === "week") {
    return `Showing ${formatShortDate(start)} - ${formatShortDate(addDaysToDate(startDate, 6))}`;
  }

  if (period === "month") {
    return `Showing ${formatShortDate(start)} - ${formatShortDate(addMonthsToDate(startDate, 1))}`;
  }

  return `Showing ${formatShortDate(start)}`;
}

function formatOperationalRangeLabel(period, startDate) {
  const start = parseLocalDateInput(startDate);

  if (!start) {
    return "Showing selected period";
  }

  if (period === "week") {
    return `Showing ${formatShortDate(start)} - ${formatShortDate(addDaysToDate(startDate, 6))}`;
  }

  if (period === "month") {
    return `Showing ${formatShortDate(start)} - ${formatShortDate(addMonthsToDate(startDate, 1))}`;
  }

  return `Showing ${formatShortDate(start)}`;
}

function reportRangePreview(period, startDate) {
  const label = adminRangeLabel(period, startDate).replace(/^Showing\s/, "");
  return label || "Select a start date";
}

function reportPeriodHelp(period) {
  if (period === "week") {
    return "Report covers 7 days starting from the selected date.";
  }

  if (period === "month") {
    return "Report covers 1 month starting from the selected date.";
  }

  return "Report covers the selected date only.";
}

function filenameFromDisposition(disposition) {
  if (!disposition) {
    return "";
  }

  const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);

  if (utfMatch?.[1]) {
    return decodeURIComponent(utfMatch[1].replace(/"/g, ""));
  }

  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match?.[1] || "";
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatRelativeTime(value) {
  if (!value) {
    return "";
  }

  const timestamp = new Date(value).getTime();

  if (Number.isNaN(timestamp)) {
    return "";
  }

  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));

  if (seconds < 60) {
    return "just now";
  }

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function numberValue(value) {
  return Number(value || 0);
}

function formatChange(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value}%`;
}

function statusLabel(value) {
  const normalized = String(value || "").toUpperCase();

  if (normalized === "PENDING_COLLECTION" || value === "Pending Collection") {
    return "Pending Collection";
  }

  if (normalized === "OVERDUE" || value === "Overdue") {
    return "Overdue";
  }

  if (normalized === "COLLECTED" || value === "Collected") {
    return "Collected";
  }

  return value || "";
}

function statusClassName(value) {
  return statusLabel(value).toLowerCase().replace(/\s+/g, "-");
}

function KpiCard({ icon: Icon, tone, kpi, fallbackLabel, displayLabel, meta }) {
  const changeText = formatChange(kpi?.change_percent);
  const isPositive = Number(kpi?.change_percent) > 0;
  const isNegative = Number(kpi?.change_percent) < 0;

  return (
    <article className={`dashboard-kpi-card ${tone}`}>
      <div className="dashboard-kpi-label">
        <span>
          <Icon size={15} />
        </span>
        <p>{displayLabel || kpi?.label || fallbackLabel}</p>
      </div>
      <div className="dashboard-kpi-value-row">
        <strong>{numberValue(kpi?.value)}</strong>
        {changeText && (
          <em className={isPositive ? "up" : isNegative ? "down" : ""}>{changeText}</em>
        )}
      </div>
      <div className="dashboard-kpi-meta">
        {kpi?.comparison_label && (
          <span>
            {kpi.comparison_label}
            {kpi.comparison_value !== null && kpi.comparison_value !== undefined ? ` · ${kpi.comparison_value}` : ""}
          </span>
        )}
        {meta && <span>{meta}</span>}
      </div>
    </article>
  );
}

function TrendChart({ data = [] }) {
  const [hovered, setHovered] = useState(null);
  const chartData = data.map((item) => ({
    ...item,
    parcels_received: numberValue(item.parcels_received),
    collected_same_day: numberValue(item.collected_same_day)
  }));
  const hasData = chartData.some((item) => item.parcels_received > 0 || item.collected_same_day > 0);
  const width = 720;
  const height = 270;
  const padding = { top: 18, right: 20, bottom: 38, left: 38 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...chartData.flatMap((item) => [item.parcels_received, item.collected_same_day]));

  function point(index, key) {
    const x = padding.left + (chartData.length <= 1 ? plotWidth / 2 : (index / (chartData.length - 1)) * plotWidth);
    const y = padding.top + plotHeight - (chartData[index][key] / maxValue) * plotHeight;
    return { x, y };
  }

  function pathFor(key) {
    if (chartData.length === 0) {
      return "";
    }

    return chartData
      .map((_, index) => {
        const { x, y } = point(index, key);
        return `${index === 0 ? "M" : "L"} ${x} ${y}`;
      })
      .join(" ");
  }

  return (
    <div className="dashboard-chart-shell">
      {!hasData && <div className="dashboard-empty-overlay"></div>}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Parcels received trend chart">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padding.top + plotHeight - ratio * plotHeight;
          return (
            <g key={ratio}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="chart-grid-line" />
              <text x={8} y={y + 4} className="chart-axis-label">
                {Math.round(maxValue * ratio)}
              </text>
            </g>
          );
        })}

        <path d={pathFor("parcels_received")} className="trend-line received" />
        <path d={pathFor("collected_same_day")} className="trend-line collected" />

        {chartData.map((item, index) => {
          const received = point(index, "parcels_received");
          return (
            <g key={`${item.label}-${index}`}>
              <rect
                x={received.x - plotWidth / Math.max(chartData.length, 1) / 2}
                y={padding.top}
                width={plotWidth / Math.max(chartData.length, 1)}
                height={plotHeight}
                fill="transparent"
                onMouseEnter={() => setHovered({ item, x: received.x, y: received.y })}
                onMouseLeave={() => setHovered(null)}
              />
              <circle cx={received.x} cy={received.y} r="4" className="trend-point received" />
              <circle cx={point(index, "collected_same_day").x} cy={point(index, "collected_same_day").y} r="3" className="trend-point collected" />
              {index % Math.ceil(chartData.length / 7 || 1) === 0 && (
                <text x={received.x} y={height - 12} textAnchor="middle" className="chart-axis-label">
                  {item.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="dashboard-chart-tooltip" style={{ left: hovered.x, top: hovered.y }}>
          <strong>{hovered.item.label}</strong>
          <span>Parcels received: {hovered.item.parcels_received}</span>
          <span>Collected same day: {hovered.item.collected_same_day}</span>
        </div>
      )}
    </div>
  );
}

function DonutChart({ data = [] }) {
  const [hovered, setHovered] = useState(null);
  const chartData = ["Pending Collection", "Overdue", "Collected"].map((status) => {
    const item = data.find((entry) => entry.status === status) || {};
    return {
      status,
      count: numberValue(item.count),
      percentage: numberValue(item.percentage),
      color: STATUS_COLORS[status]
    };
  });
  const total = chartData.reduce((sum, item) => sum + item.count, 0);
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="dashboard-donut-layout">
      <div className="dashboard-donut-wrap">
        {total === 0 && <div className="dashboard-empty-donut"></div>}
        <svg viewBox="0 0 210 210" role="img" aria-label="Parcel status distribution donut">
          <circle cx="105" cy="105" r={radius} className="donut-base" />
          {chartData.map((item) => {
            const length = total === 0 ? 0 : (item.count / total) * circumference;
            const segment = (
              <circle
                key={item.status}
                cx="105"
                cy="105"
                r={radius}
                className="donut-segment"
                stroke={item.color}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
              />
            );
            offset += length;
            return segment;
          })}
        </svg>
        <div className="dashboard-donut-center">
          <span>Total</span>
          <strong>{total}</strong>
          <span>parcels</span>
        </div>
        {hovered && (
          <div className="dashboard-donut-tooltip">
            <strong>{hovered.status}</strong>
            <span>{hovered.count} parcels</span>
            <span>{hovered.percentage}%</span>
          </div>
        )}
      </div>
      <div className="dashboard-donut-legend">
        {chartData.map((item) => (
          <div key={item.status}>
            <i style={{ background: item.color }} />
            <span>{item.status}</span>
            <strong>
              {item.count} ({item.percentage}%)
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function SystemSummary({ summary = {} }) {
  const items = [
    { label: "Active Users", value: summary.active_users, icon: UserCheck, tone: "green" },
    { label: "Guards", value: summary.guards, icon: ShieldAlert, tone: "blue" },
    { label: "Residents", value: summary.residents, icon: Users, tone: "purple" },
    { label: "Units", value: summary.units, extra: `${numberValue(summary.towers)} Blocks`, icon: Home, tone: "navy" }
  ];

  return (
    <div className="dashboard-system-grid">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <article className={`dashboard-system-card ${item.tone}`} key={item.label}>
            <span>
              <Icon size={15} />
            </span>
            <strong>{numberValue(item.value)}</strong>
            <p>
              {item.label}
              {item.extra ? ` · ${item.extra}` : ""}
            </p>
          </article>
        );
      })}
    </div>
  );
}

function ActivityFeed({ activities = [], emptyMessage = "No recent activity yet." }) {
  if (activities.length === 0) {
    return <div className="dashboard-empty-state">{emptyMessage}</div>;
  }

  return (
    <div className="dashboard-activity-list">
      {activities.map((activity, index) => (
        <article key={`${activity.type}-${activity.created_at}-${index}`}>
          <span className="dashboard-activity-icon">
            <Package size={15} />
          </span>
          <div>
            <strong>{activity.title}</strong>
            <p>{activity.description}</p>
          </div>
          {activity.status && <em className={`dashboard-status ${statusClassName(activity.status)}`}>{statusLabel(activity.status)}</em>}
          <time>{formatRelativeTime(activity.created_at)}</time>
        </article>
      ))}
    </div>
  );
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

        {error && (
          <div className="dashboard-error" role="alert">
            {error}
            <button type="button" className="adm-secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
          </div>
        )}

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

        {isLoading && !dashboard ? (
          <div className="dashboard-loading">
            <Spinner />
            <span>Loading guard dashboard...</span>
          </div>
        ) : dashboard && (
          <>
            <ParcelSummary summary={dashboard.parcel_summary} rooms={dashboard.rooms} roomId={applied?.summary_room_id ?? filters.summary_room_id} day={dashboard.today}
              busy={isLoading} onRoomChange={value => setFilters(current => ({ ...current, summary_room_id: value }))} />

            <DisputeActions disputes={dashboard.disputes} filter={applied?.priority_filter || 'MY_REVIEW'}
              role="GUARD" busy={isLoading} disabled={pending}
              onChanged={() => setRevision(value => value + 1)}
              onFilter={value => setFilters(current => ({ ...current, priority_filter: value }))} />

          </>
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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState('');
  const [search, setSearch] = useSearchQuery({ setPage });
  const [parcelData, setParcelData] = useState({ items: [], pagination: { page: 1, limit: 10, total: 0, total_pages: 0 } });
  const [selectedParcelIds, setSelectedParcelIds] = useState([]);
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
  const parcelsHeadingRef = useRef(null);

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
        sort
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
  }, [activeTab, debouncedSearch, page, roomId, pageSize, sort]);

  useEffect(() => {
  }, [activeTab, debouncedSearch, roomId, pageSize, sort]);

  useEffect(() => {
    if (!toastMessage) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToastMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  function handleTabChange(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  function reviewWaitingParcels() {
    setActiveTab('pending'); setRoomId(''); setSearch(''); setDebouncedSearch(''); setSort(''); setPage(1);
    window.requestAnimationFrame(() => {
      parcelsHeadingRef.current?.focus({ preventScroll: true });
      parcelsHeadingRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  }

  function handleTabKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
    handleTabChange(next === 0 ? 'pending' : 'history');
    tabRefs.current[next]?.focus();
  }

  async function handleGenerateQr() {
    if (generatingQrRef.current || !selectedParcelIds.length) {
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
      const response = await createResidentCollection(selectedParcelIds);
      saveResidentCollectionSession({
        resident_id: user.user_id,
        collection: response.collection,
        parcel_ids: response.collection.parcels.map(parcel => parcel.parcel_id),
        unit: summary?.unit || null
      });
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
  const total = numberValue(pagination.total);
  const limit = numberValue(pagination.limit || pageSize);
  const currentPage = numberValue(pagination.page || page);
  const totalPages = Math.max(1, numberValue(pagination.total_pages));
  const start = total === 0 ? 0 : (numberValue(pagination.page || page) - 1) * limit + 1;
  const end = total === 0 ? 0 : Math.min(start + limit - 1, total);

  return (
    <ProtectedLayout profile={residentProfile} hideTopActions>
      <section className="dashboard-page resident-dashboard-page animate-rise">
        <DashboardGreeting />
        <ResidentCollectionResume key={user.user_id} residentId={user.user_id} />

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

            <section className="resident-parcels-section">
              <div className="resident-parcels-heading">
                <h2 ref={parcelsHeadingRef} tabIndex={-1}>My Parcels</h2>
                <p>{summary?.unit?.unit_full_code || ''}</p>
              </div>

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

              <div className="resident-parcel-toolbar"><label className="resident-search">
                <ListFilter size={19} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search my parcels"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filter by tracking number or courier"
                />
              </label>
              <label className="resident-room-filter"><span className="sr-only">Parcel room</span>
                <select aria-label="Filter by parcel room" value={roomId} onChange={event => { setRoomId(event.target.value); setPage(1); }}>
                  <option value="">All parcel rooms</option>
                  {(summary?.parcel_rooms || []).map(room => <option key={room.id || 'unassigned'} value={room.id || 'unassigned'}>{room.name}</option>)}
                </select>
              </label>
              <label className="resident-sort-filter"><span className="sr-only">Sort parcels</span>
                <select aria-label="Sort parcels" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}>
                  <option value="">{activeTab === 'pending' ? 'Collection priority' : 'Recently collected'}</option>
                  <option value="registered_desc">Newest registered</option><option value="registered_asc">Oldest registered</option>
                </select>
              </label></div>

              <div id="resident-parcel-results" role="tabpanel" aria-labelledby={`resident-tab-${activeTab}`} aria-busy={isParcelsLoading} tabIndex={0}>
              {parcelsError ? <ResidentNotice title="Parcels couldn't be loaded" message={parcelsError} onRetry={() => loadParcels()} busy={isParcelsLoading} /> : <ResidentParcelList
                tab={activeTab}
                parcels={parcelData.items || []}
                selectedParcelIds={selectedParcelIds}
                onToggleParcel={id => setSelectedParcelIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])}
                onToggleAllVisible={() => {
                  const ids = (parcelData.items || []).map(parcel => parcel.parcel_id);
                  setSelectedParcelIds(current => ids.every(id => current.includes(id)) ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])]);
                }}
                isLoading={isParcelsLoading}
                search={debouncedSearch}
                roomId={roomId}
                onView={viewParcel}
                detailsLoading={detailsLoading}
                sort={sort}
                onSort={() => { setSort(current => current === 'registered_desc' ? 'registered_asc' : 'registered_desc'); setPage(1); }}
              />}
              {!parcelsError && !isParcelsLoading && <div className="resident-list-pagination compact-table-footer compact-table-detached-footer">
                <label className="resident-page-size">Rows per page:
                  <select aria-label="Rows per page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>
                    {[10, 20, 30, 50].map(size => <option value={size} key={size}>{size}</option>)}
                  </select>
                </label>
                <span aria-live="polite">{start}-{end} of {total}</span>
                <div className="resident-page-buttons">
                  <button type="button" aria-label="First parcel page" title="First page" disabled={currentPage <= 1} onClick={() => setPage(1)}><ChevronsLeft size={18} /></button>
                  <button type="button" aria-label="Previous parcel page" title="Previous page" disabled={currentPage <= 1} onClick={() => setPage(current => Math.max(1, current - 1))}><ChevronLeft size={18} /></button>
                  <button type="button" aria-label="Next parcel page" title="Next page" disabled={currentPage >= totalPages} onClick={() => setPage(current => Math.min(totalPages, current + 1))}><ChevronRight size={18} /></button>
                  <button type="button" aria-label="Last parcel page" title="Last page" disabled={currentPage >= totalPages} onClick={() => setPage(totalPages)}><ChevronsRight size={18} /></button>
                </div>
              </div>}
              {detailsLoading && <p role="status" className="resident-detail-status">Loading parcel details...</p>}
              {detailsError && <ResidentNotice title="Parcel details unavailable" message={detailsError} />}
              </div>
            </section>

            {!!selectedParcelIds.length && <div className="resident-collection-bar">
              <div><strong>{selectedParcelIds.length}</strong><span>{selectedParcelIds.length === 1 ? 'parcel selected' : 'parcels selected'}</span></div>
              <div><button type="button" onClick={() => setSelectedParcelIds([])}>Clear</button>
                <button type="button" className="primary" disabled={isGeneratingQr} onClick={handleGenerateQr}><QrCode size={16} />{isGeneratingQr ? 'Generating...' : 'Generate QR Code'}</button></div>
            </div>}

          </>
        )}
      </section>
      {detailsParcel && <ParcelDetailsDialog resident parcel={detailsParcel} onClose={() => setDetailsParcel(null)} />}
    </ProtectedLayout>
  );
}

export function DashboardPage({ analytics = false }) {
  const { user } = useAuth();
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportType, setReportType] = useState("dashboard_summary");
  const [reportRoomId, setReportRoomId] = useState("");
  const [reportRooms, setReportRooms] = useState([]);
  const [reportRoomsLoading, setReportRoomsLoading] = useState(false);
  const [reportRoomsError, setReportRoomsError] = useState("");
  const [reportFormat, setReportFormat] = useState("pdf");
  const [reportPeriod, setReportPeriod] = useState("week");
  const [reportStartDate, setReportStartDate] = useState(malaysiaToday());
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportError, setReportError] = useState("");
  const [toastMessage, setToastMessage] = useState("");


  const isAdmin = user?.role === "ADMIN";
  const isGuard = user?.role === "GUARD";
  const isResident = user?.role === "RESIDENT";

  function openReportModal() {
    setReportError("");
    setIsReportModalOpen(true);
  }

  async function loadReportRooms() {
    setReportRoomsLoading(true);
    setReportRoomsError("");
    try {
      const data = await getParcelRooms();
      setReportRooms(data.parcel_rooms || []);
    } catch (requestError) {
      setReportRoomsError(requestError.message || "Unable to load parcel rooms.");
    } finally {
      setReportRoomsLoading(false);
    }
  }

  useEffect(() => {
    if (isAdmin && isReportModalOpen && reportType === "parcel_records") loadReportRooms();
  }, [isAdmin, isReportModalOpen, reportType]);

  function closeReportModal() {
    if (isGeneratingReport) {
      return;
    }

    setReportError("");
    setIsReportModalOpen(false);
  }

  async function handleGenerateReport(event) {
    event.preventDefault();
    if (isGeneratingReport) return;
    setReportError("");
    setIsGeneratingReport(true);

    try {
      const params = new URLSearchParams({
        report_type: reportType,
        format: reportFormat,
        period: reportPeriod,
        start_date: reportStartDate
      });
      if (reportType === "parcel_records" && reportRoomId) params.set("parcel_room_id", reportRoomId);
      const { blob, filename: disposition } = await apiDownload(
        `/dashboard/admin/reports/export?${params.toString()}`
      );
      const filename =
        filenameFromDisposition(disposition) ||
        `parcel-nexus-${reportType}-${reportPeriod}-${reportStartDate}.${reportFormat}`;

      downloadBlob(blob, filename);
      setIsReportModalOpen(false);
      setToastMessage("Report downloaded successfully.");
    } catch (requestError) {
      if (requestError.status === 403) {
        setReportError("Permission denied. Only Admin can generate system reports.");
      } else {
        setReportError(requestError.message || "Report export failed. Please try again.");
      }
    } finally {
      setIsGeneratingReport(false);
    }
  }

  useEffect(() => {
    if (!toastMessage) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToastMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  if (isGuard) {
    return <GuardDashboard />;
  }

  if (isResident) {
    return <ResidentDashboard />;
  }

  if (!isAdmin) {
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
    <ProtectedLayout hideTopActions dashboardVariant>
      <AdminDashboardView onReport={openReportModal} toast={toastMessage} analytics={analytics} />
        {isReportModalOpen && typeof document !== "undefined" && createPortal((
          <ModalBackdrop className="dashboard-modal-overlay workspace-theme-surface" onClose={closeReportModal} disabled={isGeneratingReport}>
            <form className="dashboard-report-modal" role="dialog" aria-modal="true" aria-labelledby="dashboard-report-title" onSubmit={handleGenerateReport}>
              <div className="dashboard-report-modal-header">
                <div>
                  <h2 id="dashboard-report-title">Generate System Report</h2>
                  <p>Download a report for the selected period.</p>
                </div>
                <button
                  aria-label="Close report modal"
                  className="dashboard-modal-close"
                  type="button"
                  onClick={closeReportModal}
                  disabled={isGeneratingReport}
                >
                  <X size={18} />
                </button>
              </div>

              {reportError && (
                <div className="dashboard-report-error" role="alert">
                  {reportError}
                </div>
              )}

              <div className="dashboard-report-modal-body">
                <div className="dashboard-report-field">
                  <label>Report Type</label>
                  <div className="dashboard-report-type-list">
                    {REPORT_TYPES.map((option) => (
                      <button type="button"
                        className={`dashboard-report-type ${reportType === option.value ? "active" : ""}`}
                        key={option.value}
                        aria-pressed={reportType === option.value}
                        onClick={() => setReportType(option.value)}
                      >
                        <span>
                          <FileText size={16} />
                        </span>
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="dashboard-report-grid">
                  <div className="dashboard-report-field">
                    <label>Format</label>
                    <div className="dashboard-report-segment">
                      {REPORT_FORMATS.map((option) => (
                        <button
                          className={reportFormat === option.value ? "active" : ""}
                          type="button"
                          key={option.value}
                          onClick={() => setReportFormat(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dashboard-report-field">
                    <label>Period</label>
                    <div className="dashboard-report-segment">
                      {PERIODS.map((option) => (
                        <button
                          className={reportPeriod === option.value ? "active" : ""}
                          type="button"
                          key={option.value}
                          onClick={() => setReportPeriod(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="dashboard-report-field">
                  <label htmlFor="report-start-date">Start Date</label>
                  <input
                    id="report-start-date"
                    className="dashboard-report-date"
                    type="date"
                    value={reportStartDate}
                    onChange={(event) => setReportStartDate(event.target.value || getLocalDateInputValue())}
                    required
                  />
                  <p>{reportPeriodHelp(reportPeriod)}</p>
                </div>

                <div className="dashboard-report-preview">
                  <span>Range preview</span>
                  <strong>{reportRangePreview(reportPeriod, reportStartDate)}</strong>
                </div>
                {reportType === "parcel_records" && <div className="dashboard-report-field dashboard-report-room-field">
                  <label htmlFor="report-parcel-room">Parcel Room</label>
                  <select id="report-parcel-room" className="dashboard-report-date" value={reportRoomId}
                    onChange={(event) => setReportRoomId(event.target.value)}>
                    <option value="">All Rooms</option>
                    <option value="unassigned">Not Assigned</option>
                    {reportRooms.map((room) => <option key={room.id} value={room.id}>{room.name}{room.is_active ? "" : " (inactive)"}</option>)}
                  </select>
                  {reportRoomsLoading && <p role="status">Loading parcel rooms...</p>}
                  {reportRoomsError && <div role="alert"><p>{reportRoomsError}</p>
                    <button className="secondary-button" type="button" onClick={loadReportRooms}>Retry loading rooms</button></div>}
                </div>}
              </div>

              <div className="dashboard-report-modal-footer">
                <button
                  className="dashboard-report-secondary"
                  type="button"
                  onClick={closeReportModal}
                  disabled={isGeneratingReport}
                >
                  Cancel
                </button>
                <button className="dashboard-report-primary" type="submit" disabled={isGeneratingReport}>
                  {isGeneratingReport ? "Generating..." : "Generate Report"}
                </button>
              </div>
            </form>
          </ModalBackdrop>
        ), document.body)}
    </ProtectedLayout>
  );
}
