import { Building2, Download, RectangleHorizontal, RectangleVertical, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnalyticsChart, AnalyticsPanel } from './AnalyticsCharts.jsx';
import JellyRadio from './JellyRadio.jsx';
import ReportPdfPreview from './ReportPdfPreview.jsx';
import { Spinner } from './Spinner.jsx';
import { ParcelFilterDropdown } from './ParcelFilterDropdown.jsx';
import { apiDownload, apiRequest } from '../services/api.js';
import { analyticsDateRangeLabel, analyticsNumber as number, analyticsRange, dashboardTrendRange } from '../utils/analytics.js';
import { dashboardPdfFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';
import '../styles/analytics.css';

const roomLabel = room => room.name + (room.is_active ? '' : ' (inactive)');

function pdfDownloadName(value) {
  const name = value.trim().replace(/(?:\.pdf)+$/i, '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '');
  if (!name) return '';
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name);
  return (reserved ? '_' : '') + name + '.pdf';
}

function RoomFilter({ rooms, value, onChange, label = 'Parcel room' }) {
  return <div className="analytics-room-filter">
    <ParcelFilterDropdown id="analytics-room" icon={Building2} label="Room:" ariaLabel={label} value={value} onChange={onChange}
      options={[{ value: '', label: 'All Parcel Rooms' }, ...rooms.map(room => ({ value: room.id, label: roomLabel(room) }))]} />
  </div>;
}
function ReportDialog({ filters, room, onClose }) {
  const ref = useRef(null);
  const exporting = useRef(false);
  const [isExporting, setIsExporting] = useState(false), [exportError, setExportError] = useState('');
  const [fileName, setFileName] = useState(''), [orientation, setOrientation] = useState('portrait');
  const [request, setRequest] = useState(null), [previewed, setPreviewed] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const query = new URLSearchParams({ ...filters, orientation, preview: '1' }).toString();
  const key = query + ':' + attempt;
  const result = request?.key === key ? request.result : null;
  const error = request?.key === key ? request.error : '';
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow, dialog = ref.current;
    dialog.showModal(); document.body.style.overflow = 'hidden';
    return () => { dialog.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    apiDownload('/dashboard/admin/analytics/dashboard.pdf?' + query, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setRequest({ key, result });
    }).catch(error => {
      if (!controller.signal.aborted) setRequest({ key, error: error.message || 'Unable to generate the report.' });
    });
    return () => controller.abort();
  }, [query, key]);
  async function download(event) {
    event.preventDefault();
    if (!result || previewed !== result || exporting.current) return;
    exporting.current = true; setIsExporting(true); setExportError('');
    try {
      const filename = pdfDownloadName(fileName) || result.filename.match(/filename="([^"]+)"/)?.[1] || dashboardPdfFilename(room);
      await downloadAuditedFile(result.blob, { dataset: 'Management Summary', filename,
        filters: [room, filters.from && `From ${filters.from}`, filters.to && `To ${filters.to}`,
          filters.group && `Group: ${filters.group}`, `Orientation: ${orientation}`] });
      onClose();
    } catch (failure) { setExportError(failure.message || 'Unable to export the PDF.'); }
    finally { exporting.current = false; setIsExporting(false); }
  }
  return createPortal(<dialog ref={ref} className="analytics-report-dialog workspace-theme-surface" aria-labelledby="analytics-report-title" onCancel={event => { event.preventDefault(); if (!exporting.current) onClose(); }}><form onSubmit={download}>
    <header><div><h2 id="analytics-report-title">Export PDF</h2><p>{room}</p></div><button type="button" autoFocus aria-label="Close report" title="Close report" disabled={isExporting} onClick={onClose}><X size={18} /></button></header>
    <div className="analytics-report-body">
      <fieldset className="analytics-report-settings" disabled={isExporting}>
        <label><span>File name</span><input type="text" placeholder={dashboardPdfFilename(room)} value={fileName} maxLength={120} onChange={event => setFileName(event.target.value)} /></label>
        <fieldset className="analytics-report-orientation">
          <legend>Orientation</legend>
          <div>
            {[['portrait', 'Portrait', RectangleVertical], ['landscape', 'Landscape', RectangleHorizontal]].map(([value, label, Icon]) => (
              <label key={value}>
                <input className="sr-only" type="radio" name="report-orientation" value={value} checked={orientation === value} onChange={() => { setRequest(null); setOrientation(value); }} />
                <Icon size={16} aria-hidden="true" />{label}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>
      <section className="analytics-report-preview" aria-label="PDF document">
        <div className="analytics-report-sheet" data-orientation={orientation} aria-busy={!error && (!result || previewed !== result)}>
          {error ? <div className="analytics-report-preview-state"><p role="alert">{error}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
            : result ? <ReportPdfPreview key={key} result={result} onReady={setPreviewed} />
            : <span className="sr-only" role="status">Preparing report preview...</span>}
        </div>
      </section>
    </div>
    {exportError && <p className="analytics-request-error" role="alert">{exportError}</p>}
    <footer><button type="button" onClick={onClose} disabled={isExporting}>Cancel</button><button type="submit" className="analytics-primary" disabled={!result || previewed !== result || isExporting}><Download size={16} aria-hidden="true" />{isExporting ? 'Exporting...' : 'Export PDF'}</button></footer>
  </form></dialog>, document.body);
}

const series = [
  { field: 'registered', label: 'Registered', color: 'var(--analytics-main)' },
  { field: 'collected', label: 'Collected', color: 'var(--analytics-collected)' }
];
const trendIntervals = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

export function useDashboardAnalytics(roomId, revision) {
  const [state, setState] = useState({ data: null, error: '', key: '' });
  const filters = { ...analyticsRange('30'), room_id: roomId, group: 'day' };
  const query = new URLSearchParams(filters).toString(), key = query + ':' + revision;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/dashboard/admin/analytics?' + query, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, error: '', key });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ data: null, error: error.message || 'Unable to load dashboard charts.', key });
    });
    return () => controller.abort();
  }, [query, key]);

  return { filters, revision, dataKey: state.key, busy: state.key !== key,
    data: state.data, error: state.key === key ? state.error : '' };
}

export function DashboardAnalyticsToolbar({ analytics, rooms, roomId, onRoomChange, trendGroup, operationsReady }) {
  const [report, setReport] = useState(null);
  const room = rooms.find(item => item.id === roomId);
  return <>
    <div className="analytics-toolbar" role="group" aria-label="Dashboard filters">
      {rooms.length <= 2
        ? <JellyRadio className="ops-dashboard-room-filter dashboard-room-tabs" ariaLabel="Parcel room" value={roomId} onChange={onRoomChange}
          items={[{ value: '', label: 'All Rooms' }, ...rooms.map(room => ({ value: room.id, label: roomLabel(room) }))]} />
        : <RoomFilter rooms={rooms} value={roomId} onChange={onRoomChange} />}
      <div className="ops-dashboard-toolbar-actions">
        <button type="button" className="ops-dashboard-report" aria-label="Export PDF" title="Export PDF" disabled={analytics.busy || !analytics.data || !operationsReady} onClick={() => setReport({
          ...dashboardTrendRange(trendGroup, analytics.filters.to), group: trendGroup, room_id: roomId
        })}><Download size={16} aria-hidden="true" /><span>Export PDF</span></button>
      </div>
    </div>
    {report && <ReportDialog filters={report} room={room ? roomLabel(room) : 'All Rooms'} onClose={() => setReport(null)} />}
  </>;
}

export function DashboardParcelVolume({ analytics, group, onGroupChange }) {
  const [motion, setMotion] = useState({ key: '', enabled: true });
  const [trend, setTrend] = useState({ data: null, error: '', key: '' });
  const range = dashboardTrendRange(group, analytics.filters.to);
  const query = new URLSearchParams({ ...range, room_id: analytics.filters.room_id, group }).toString();
  const key = query + ':' + analytics.revision;
  useEffect(() => {
    if (group === 'day') return;
    const controller = new AbortController();
    apiRequest('/dashboard/admin/analytics?' + query, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setTrend({ data, error: '', key, group });
    }).catch(error => {
      if (!controller.signal.aborted) setTrend({ data: null, error: error.message || 'Unable to load parcel volume.', key });
    });
    return () => controller.abort();
  }, [group, query, key]);
  const busy = group === 'day' ? analytics.busy : trend.key !== key;
  const error = group === 'day' ? analytics.error : trend.key === key ? trend.error : '';
  const data = group === 'day' ? analytics.data : trend.group === group ? trend.data : null;
  const dataKey = group === 'day' ? analytics.dataKey : trend.key;
  const rows = data?.registration_trend || [];
  const summary = data?.parcel_summary;
  const tools = <div className="analytics-segmented" role="group" aria-label="Trend interval">
    {Object.entries(trendIntervals).map(([value,label]) => <button key={value} type="button" aria-pressed={group === value} onClick={event => {
      if (group !== value) {
        const nextQuery = new URLSearchParams({ ...dashboardTrendRange(value, analytics.filters.to), room_id: analytics.filters.room_id, group: value });
        setMotion({ key: nextQuery + ':' + analytics.revision, enabled: event.detail > 0 });
        onGroupChange(value);
      }
    }}>{label}</button>)}
  </div>;
  const dates = analyticsDateRangeLabel(range);
  return <AnalyticsPanel title="Parcel Volume Trends" note={summary ? `${dates} \u00b7 ${number(summary.registered)} registered \u00b7 ${number(summary.collected)} collected` : dates} tools={tools} className="ops-volume-panel" busy={busy}>
    {busy && !data ? <div className="ops-chart-placeholder" role="status"><Spinner label="Loading parcel volume..." /></div>
      : error ? <p className="ops-chart-placeholder">Parcel volume is unavailable.</p>
      : rows.some(row => row.registered || row.collected) ? <AnalyticsChart label="Parcel volume trend" rows={rows} line lineReveal={dataKey} animateReveal={motion.key !== dataKey || motion.enabled} plotHeight={184} series={series} />
      : <p className="ops-chart-placeholder">No parcels were registered or collected in this period.</p>}
  </AnalyticsPanel>;
}

export function DashboardIssueTypes({ analytics }) {
  const { data, busy, error } = analytics;
  const rows = (data?.dispute_issues || []).filter(row => row.count > 0);
  const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
  return <AnalyticsPanel title="Issues by Category" note={data && number(total) + (total === 1 ? ' issue' : ' issues') + ' reported in the last 30 days'} className="ops-issue-types-panel" busy={busy}>
    {busy && !data ? <div className="ops-chart-placeholder" role="status"><Spinner label="Loading issue types..." /></div>
      : error ? <p className="ops-chart-placeholder">Issue counts are unavailable.</p>
      : total ? <AnalyticsChart label="Reported issue counts" rows={rows} horizontal unit="issues" color="var(--analytics-issue-bar)" showReadout={false} />
      : <p className="ops-chart-placeholder">No issues were reported in this period.</p>}
  </AnalyticsPanel>;
}
