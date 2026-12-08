import PDFDocument from 'pdfkit';
import { pool } from '../db/pool.js';
import { ANALYTICS_ISSUES } from '../utils/adminAnalytics.js';
import { getAdminAnalytics } from './adminAnalytics.service.js';
import { getAdminOperations } from './adminOperations.service.js';
import { malaysiaDate } from '../utils/adminOperations.js';
import { readCondominiumInformation } from './condominiumInformation.service.js';
import { condominiumFilenamePrefix } from '../utils/condominiumInformation.js';

const title = 'Management Summary';
const ink = '#22262d', muted = '#626874', border = '#e1e5ed', surface = '#f5f6f8';
const blue = '#406aa5', green = '#54853d', red = '#b63b50', redSoft = '#fbecef';
const alertRed = '#dc1515', alertSoft = '#fff0f2', alertDot = '#ff0a0a';
const accent = '#1d4ed8', accentSoft = '#dbeafe';
const groupLabel = { day: 'Daily', week: 'Weekly', month: 'Monthly' };
const statusStyle = {
  OPEN: ['New', accent, '#eff6ff'],
  IN_REVIEW_GUARD: ['In review', '#8a5b12', '#fff3da'],
  ESCALATED: ['Escalated', red, redSoft],
  IN_REVIEW_ADMIN: ['Investigation (admin)', accent, accentSoft]
};
const dayMs = 86400000;
const number = value => Number(value || 0).toLocaleString('en-MY');
const chartDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const chartDateWithYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const updatedDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
const exportDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur'
});

export async function generateDashboardReport({ requester, filters = {} }) {
  if (requester?.role !== 'ADMIN') return { error: 'FORBIDDEN' };
  const orientation = filters.orientation ?? 'portrait';
  if (!['portrait', 'landscape'].includes(orientation)) return { error: 'INVALID_REPORT_ORIENTATION' };

  const trend = await getAdminAnalytics({ requester, filters });
  if (trend.error) return trend;
  const { room, range } = trend;
  const issueFrom = new Date(Date.parse(range.to) - 29 * dayMs).toISOString().slice(0, 10);
  const issueAnalytics = trend.group === 'day' && range.from === issueFrom ? trend : await getAdminAnalytics({
    requester, filters: { from: issueFrom, to: range.to, group: 'day', room_id: room.id || '' }
  });
  if (issueAnalytics.error) return issueAnalytics;

  const operations = await getAdminOperations({
    requester, filters: { summary_room_id: room.id || '', dispute_room_id: room.id || '', priority_filter: 'UNRESOLVED' }
  });
  if (operations.error) return operations;
  const handlerIds = [...new Set(operations.disputes.action_items.flatMap(issue => issue.handlers.slice(0, 3))
    .filter(handler => handler.profile_photo_updated_at).map(handler => handler.user_id))];
  const photos = handlerIds.length ? (await pool.query(`SELECT user_id, profile_photo FROM users
    WHERE user_id = ANY($1::uuid[]) AND status = 'ACTIVE' AND role IN ('ADMIN', 'GUARD') AND profile_photo IS NOT NULL`, [handlerIds])).rows : [];
  const { name: condominiumName } = await readCondominiumInformation();
  const content = await renderDashboardPdf({ condominiumName,
    trend, operations, issueCategories: issueAnalytics.dispute_issues, photos: new Map(photos.map(photo => [photo.user_id, photo.profile_photo])),
    exportedBy: [requester.first_name, requester.last_name].filter(Boolean).join(' ').trim() || requester.email || 'Admin',
    exportedAt: new Date()
  }, orientation);
  const roomName = (room.id ? room.name : 'All Rooms').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
  return { content, contentType: 'application/pdf',
    filename: `${condominiumFilenamePrefix(condominiumName)}_Management Summary_${roomName}_${malaysiaDate(new Date(operations.as_of))}.pdf`,
    exportDetails: { dataset: 'Management Summary', format: 'PDF', filters: [roomName, `${range.from} to ${range.to}`, `Orientation: ${orientation}`] } };
}

function chartScale(values) {
  const maximum = Math.max(4, ...values);
  const base = 10 ** Math.floor(Math.log10(maximum / 4));
  const step = Math.max(1, Math.ceil([1, 2, 2.5, 5, 10].find(value => value * base >= maximum / 4) * base));
  return { step, ceiling: Math.ceil(maximum / step) * step };
}

function ageLabel(elapsed) {
  const days = Math.floor(elapsed / dayMs), hours = Math.floor(elapsed / 3600000), minutes = Math.floor(elapsed / 60000);
  if (days) return days + (days === 1 ? ' day' : ' days');
  if (hours) return hours + (hours === 1 ? ' hour' : ' hours');
  return minutes ? minutes + ' min' : 'less than 1 min';
}

export function renderDashboardPdf({ trend, operations, issueCategories, photos = new Map(), exportedBy = 'Admin', exportedAt = operations.as_of, condominiumName = 'GEMS Residences' }, orientation = 'portrait') {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: orientation, margin: 0, info: { Title: title, Author: condominiumName } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const landscape = orientation === 'landscape';
    const headingSize = landscape ? 14 : 12;
    const margin = landscape ? 26 : 34, width = doc.page.width - 2 * margin;
    const gap = 14, leftWidth = (width - gap) * 1.1 / 2.35, rightWidth = width - gap - leftWidth;
    const rightX = margin + leftWidth + gap, top = 96;
    const footerLeft = `Generated by ${condominiumName} parcel system \u00b7 Confidential, for management use`;
    const footerLeftWidth = width * .61, footerRightWidth = width - footerLeftWidth - 16;
    doc.font('Helvetica').fontSize(7.5);
    const exportIdentity = `Exported by ${exportedBy} (Admin)`;
    const exportTimestamp = exportDate.format(new Date(exportedAt)).replace(/\s([ap]m)$/i, '$1');
    const singleLineFooter = `${exportIdentity} \u00b7 ${exportTimestamp}`;
    const footerRight = doc.widthOfString(singleLineFooter) <= footerRightWidth
      ? singleLineFooter : `${exportIdentity}\n${exportTimestamp}`;
    const footerTextHeight = Math.max(
      doc.heightOfString(footerLeft, { width: footerLeftWidth, lineGap: 1 }),
      doc.heightOfString(footerRight, { width: footerRightWidth, lineGap: 1 })
    );
    const footerY = doc.page.height - 18 - footerTextHeight - 8, contentBottom = footerY - 12;
    const { parcel_summary: parcels, disputes, as_of: updated } = operations;
    const categories = issueCategories.filter(row => row.count > 0);
    const totalIssues = categories.reduce((sum, row) => sum + row.count, 0);
    const room = trend.room.id ? trend.room.name : 'All Rooms';
    const now = new Date(updated).getTime();

    function text(value, x, y, w, { size = 10, color = ink, bold = false, align = 'left' } = {}) {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
        .text(String(value), x, y, { width: w, height: size * 1.3, ellipsis: true, align });
    }
    function rule(x1, y1, x2, y2, color = border, weight = .65) {
      doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(weight).strokeColor(color).stroke();
    }
    function panel(x, y, w, h) {
      doc.roundedRect(x, y, w, h, 6).lineWidth(.75).strokeColor(border).stroke();
    }
    function pill(label, x, y, w, foreground, background, bold = false) {
      const size = 8.5;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
      const fit = Math.min(w, doc.widthOfString(label) + 14);
      doc.roundedRect(x, y, fit, 17, 8.5).fill(background);
      text(label, x + 7, y + 4, fit - 14, { size, color: foreground, bold });
    }
    function kpi(label, value, alert, x, y, w, h) {
      panel(x, y, w, h);
      text(label, x + 12, y + 12, w - 24, { size: 9.5, bold: true });
      text(number(value), x + 12, y + 31, w - 24, { size: 26, bold: true });
      if (alert) pill(alert, x + 12, y + 62, w - 24, alertRed, alertSoft, true);
    }
    function metrics(x, y, w, h) {
      const spacing = 9, half = (w - spacing) / 2, row = (h - spacing) / 2;
      kpi('Total Parcels Awaiting Collection', parcels.awaiting_collection, '', x, y, half, row);
      kpi('Parcels Overdue', parcels.overdue, parcels.overdue_over_60_days > 0
        ? number(parcels.overdue_over_60_days) + ' overdue for more than 60 days' : '', x + half + spacing, y, half, row);
      kpi('Unresolved Issues', disputes.unresolved_total, disputes.unresolved_over_7_days > 0
        ? number(disputes.unresolved_over_7_days) + ' open for more than 7 days' : '', x, y + row + spacing, w, row);
    }
    function volume(x, y, w, h) {
      panel(x, y, w, h);
      text('Parcel Volume Trends', x + 12, y + 12, w - 155, { size: headingSize, bold: true });
      const controlX = x + w - 139;
      doc.roundedRect(controlX, y + 9, 127, 20, 5).fill(surface);
      Object.entries(groupLabel).forEach(([value, label], index) => {
        const active = value === trend.group, left = controlX + 2 + index * 41;
        if (active) doc.roundedRect(left, y + 11, 41, 16, 4).fill(accentSoft);
        text(label, left, y + 14, 41, { size: 8.5, align: 'center', color: active ? accent : muted });
      });
      const from = new Date(trend.range.from), to = new Date(trend.range.to);
      const dates = (from.getUTCFullYear() === to.getUTCFullYear() ? chartDate : chartDateWithYear).format(from) + ' - ' + chartDateWithYear.format(to);
      text(`${dates} · ${number(trend.parcel_summary.registered)} registered · ${number(trend.parcel_summary.collected)} collected`, x + 12, y + 31, w - 24, { size: 9, color: muted });
      const rows = trend.registration_trend;
      if (!rows.some(row => row.registered || row.collected)) {
        text('No parcels were registered or collected in this period.', x + 12, y + h / 2, w - 24, { align: 'center', color: muted });
        return;
      }
      const series = [['registered', 'Registered', blue], ['collected', 'Collected', green]];
      const { step, ceiling } = chartScale(rows.flatMap(row => [row.registered, row.collected]));
      const startX = x + 34, endX = x + w - 15, startY = y + 70, endY = y + h - 26;
      const yAt = value => endY - value / ceiling * (endY - startY);
      const xAt = index => startX + (rows.length === 1 ? .5 : index / (rows.length - 1)) * (endX - startX);
      for (let value = 0; value <= ceiling; value += step) {
        rule(startX, yAt(value), endX, yAt(value));
        text(number(value), x + 6, yAt(value) - 5, 22, { size: 8, align: 'right', color: muted });
      }
      series.forEach(([field, label, color], index) => {
        const lx = x + 12 + index * 80;
        rule(lx, y + 54, lx + 19, y + 54, color, 1.5);
        text(label, lx + 24, y + 49, 56, { size: 9, color: muted });
        rows.forEach((row, i) => {
          if (i === 0) doc.moveTo(xAt(i), yAt(row[field]));
          else doc.lineTo(xAt(i), yAt(row[field]));
        });
        doc.lineWidth(1.5).strokeColor(color).stroke();
        doc.circle(xAt(rows.length - 1), yAt(rows.at(-1)[field]), 2).fill(color);
      });
      const labelStep = Math.max(1, Math.ceil(rows.length / Math.floor((endX - startX) / 50)));
      rows.forEach((row, index) => {
        const last = index === rows.length - 1, point = xAt(index);
        if (index && !last && (index % labelStep || endX - point < 46)) return;
        text(row.label.replace(/^Week of /, ''), last ? endX - 50 : index ? point - 25 : startX, endY + 9, 50,
          { size: 8, color: muted, align: last ? 'right' : index ? 'center' : 'left' });
      });
    }
    function categoryChart(x, y, w, h) {
      panel(x, y, w, h);
      text('Issues by Category', x + 12, y + 12, w - 24, { size: headingSize, bold: true });
      text(`${number(totalIssues)} ${totalIssues === 1 ? 'issue' : 'issues'} reported in the last 30 days`, x + 12, y + 31, w - 24, { size: 9, color: muted });
      if (!categories.length) {
        text('No issues were reported in this period.', x + 12, y + h / 2, w - 24, { align: 'center', color: muted });
        return;
      }
      const plotX = x + 134, plotWidth = w - 161, plotY = y + 50, plotHeight = h - 76;
      const rowHeight = plotHeight / categories.length;
      const { step, ceiling } = chartScale(categories.map(row => row.count));
      for (let value = 0; value <= ceiling; value += step) {
        const tick = plotX + value / ceiling * plotWidth;
        rule(tick, plotY, tick, plotY + plotHeight);
        text(number(value), tick - 15, plotY + plotHeight + 8, 30, { size: 8, align: 'center', color: muted });
      }
      categories.forEach(({ label, count }, index) => {
        const center = plotY + (index + .5) * rowHeight, bar = count / ceiling * plotWidth;
        text(label, x + 10, center - 5, 115, { size: 9, color: muted, align: 'right' });
        doc.rect(plotX, center - 5, bar, 10).fill(blue);
        text(number(count), plotX + bar + 4, center - 5, 22, { size: 8.5, bold: true });
      });
    }
    function handlerStack(handlers, x, y, w) {
      const count = Math.min(3, handlers.length) + Number(handlers.length > 3);
      if (!count) {
        doc.save().dash(1.4, { space: 1 }).circle(x + w / 2, y, 6).lineWidth(.8).strokeColor(muted).stroke().restore();
        text('?', x, y - 4, w, { size: 8, align: 'center', color: muted });
        return;
      }
      const visible = handlers.slice(0, 3), step = 11, first = x + w / 2 - (count - 1) * step / 2;
      visible.forEach((handler, index) => {
        const cx = first + index * step, photo = photos.get(handler.user_id);
        doc.circle(cx, y, 7).lineWidth(1).fillAndStroke(accentSoft, '#ffffff');
        if (photo) {
          let image;
          try { image = doc.openImage(photo); } catch { /* Use initials for an unreadable photo. */ }
          if (image) {
            doc.save().circle(cx, y, 6.5).clip().image(image, cx - 7, y - 7, { cover: [14, 14], align: 'center', valign: 'center' }).restore();
            return;
          }
        }
        const initials = (handler.name?.trim() || handler.role || '?').split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
        text(initials, cx - 7, y - 3.5, 14, { size: 6.5, bold: true, color: accent, align: 'center' });
      });
      if (handlers.length > 3) {
        const cx = first + 3 * step;
        doc.circle(cx, y, 7).lineWidth(1).fillAndStroke(surface, '#ffffff');
        text('+' + (handlers.length - 3), cx - 7, y - 3.5, 14, { size: 6.5, bold: true, align: 'center', color: muted });
      }
    }
    function unresolved(x, y, w, h) {
      panel(x, y, w, h);
      text('Top 5 Longest Unresolved Issues', x + 12, y + 12, w - 24, { size: headingSize, bold: true });
      const rows = disputes.action_items;
      if (!rows.length) {
        text('No unresolved issues.', x + 12, y + h / 2, w - 24, { align: 'center', color: muted });
        return;
      }
      const headings = ['Issue category', 'Unit number', 'Open for', 'Status', 'Handler'];
      const columnWidths = [.30, .17, .15, .25, .13].map(share => (w - 12) * share);
      const offsets = columnWidths.map((_, i) => x + 6 + columnWidths.slice(0, i).reduce((a, b) => a + b, 0));
      const tableY = y + 39, rowHeight = (h - 68) / 5;
      headings.forEach((label, i) => text(label, offsets[i] + 4, tableY, columnWidths[i] - 8,
        { size: 8, color: muted, align: i > 2 ? 'center' : 'left' }));
      rows.forEach((issue, index) => {
        const rowY = tableY + 17 + index * rowHeight;
        rule(x + 11, rowY, x + w - 11, rowY);
        const middle = rowY + rowHeight / 2, valueY = middle - 5;
        text(ANALYTICS_ISSUES[issue.issue_type] || issue.issue_type, offsets[0] + 4, valueY, columnWidths[0] - 8, { size: 8.5 });
        text(issue.unit_reference || issue.parcel?.unit_full_code || '\u2014', offsets[1] + 4, valueY, columnWidths[1] - 8, { size: 8.5 });
        const elapsed = now - Date.parse(issue.created_at), age = elapsed >= 0 ? ageLabel(elapsed) : '\u2014';
        text(age, offsets[2] + 4, valueY, columnWidths[2] - 8, { size: 8.5 });
        if (elapsed > 7 * dayMs) doc.circle(offsets[2] + 9 + doc.widthOfString(age), middle - 1, 2).fill(alertDot);
        const [status, foreground, background] = statusStyle[issue.status] || [issue.status, muted, surface];
        doc.font('Helvetica').fontSize(7.5);
        const badgeWidth = Math.min(columnWidths[3] - 4, doc.widthOfString(status) + 8);
        const badgeX = offsets[3] + (columnWidths[3] - badgeWidth) / 2;
        doc.roundedRect(badgeX, middle - 7, badgeWidth, 14, 3).fill(background);
        text(status, badgeX + 2, middle - 4, badgeWidth - 4, { size: 7.5, color: foreground, align: 'center' });
        handlerStack(issue.handlers, offsets[4], middle - 1, columnWidths[4]);
      });
      rule(x + 11, tableY + 17 + rows.length * rowHeight, x + w - 11, tableY + 17 + rows.length * rowHeight);
    }

    text(condominiumName, margin, 23, width, { size: 9, color: accent, bold: true });
    text(title, margin, 40, width * .58, { size: 22, bold: true });
    text('Last updated: ' + updatedDate.format(new Date(updated)), margin + width * .58, 48, width * .42, { size: 9, color: muted, align: 'right' });
    pill(room, margin, 68, width, accent, accentSoft);
    if (landscape) {
      const upper = 207, lowerY = top + upper + gap, lower = contentBottom - lowerY;
      metrics(margin, top, leftWidth, upper);
      volume(rightX, top, rightWidth, upper);
      categoryChart(margin, lowerY, leftWidth, lower);
      unresolved(rightX, lowerY, rightWidth, lower);
    } else {
      metrics(margin, top, width, 179);
      volume(margin, 287, width, 183);
      categoryChart(margin, 482, width, 137);
      unresolved(margin, 631, width, contentBottom - 631);
    }
    rule(margin, footerY, margin + width, footerY);
    doc.font('Helvetica').fontSize(7.5).fillColor(muted);
    doc.text(footerLeft, margin, footerY + 8, { width: footerLeftWidth, lineGap: 1 });
    doc.text(footerRight, margin + footerLeftWidth + 16, footerY + 8,
      { width: footerRightWidth, lineGap: 1, align: 'right' });
    doc.end();
  });
}
