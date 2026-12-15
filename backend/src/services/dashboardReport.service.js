import PDFDocument from 'pdfkit';
import { readFileSync } from 'node:fs';
import { pool } from '../db/pool.js';
import { ANALYTICS_ISSUES } from '../utils/adminAnalytics.js';
import { DISPUTE_ISSUE_TYPES, DISPUTE_STATUS_LABELS } from '../../shared/issueLabels.mjs';
import { analyticsDateRangeLabel } from '../../shared/dashboardDates.mjs';
import { formatMalaysiaDateTime } from '../../shared/malaysiaDateTime.mjs';
import { getAdminAnalytics } from './adminAnalytics.service.js';
import { getAdminOperations } from './adminOperations.service.js';
import { malaysiaDate } from '../utils/adminOperations.js';
import { readCondominiumInformation } from './condominiumInformation.service.js';
import { condominiumFilenamePrefix } from '../utils/condominiumInformation.js';

const title = 'Management Summary';
const ink = '#22262d', muted = '#626874', border = '#e1e5ed', surface = '#f5f6f8';
const blue = '#406aa5', green = '#54853d';
const alertRed = '#dc1515', alertSoft = '#fff0f2', alertDot = '#ff0a0a';
const accent = '#1d4ed8', accentSoft = '#dbeafe';
const waiting = ['#8a5b12', '#fff3da'], selected = [accent, accentSoft];
const groupLabel = { day: 'Daily', week: 'Weekly', month: 'Monthly' };
const emptyIssuesArt = readFileSync(new URL('../../assets/dashboard-issues-empty.png', import.meta.url));
const statusStyle = {
  OPEN: waiting,
  IN_REVIEW_GUARD: selected,
  ESCALATED: waiting,
  IN_REVIEW_ADMIN: selected
};
const dayMs = 86400000;
const number = value => Number(value || 0).toLocaleString('en-MY');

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
    const exportTimestamp = formatMalaysiaDateTime(exportedAt);
    const singleLineFooter = `${exportIdentity} \u00b7 ${exportTimestamp}`;
    const footerRight = doc.widthOfString(singleLineFooter) <= footerRightWidth
      ? singleLineFooter : `${exportIdentity}\n${exportTimestamp}`;
    const footerTextHeight = Math.max(
      doc.heightOfString(footerLeft, { width: footerLeftWidth, lineGap: 1 }),
      doc.heightOfString(footerRight, { width: footerRightWidth, lineGap: 1 })
    );
    const footerY = doc.page.height - 18 - footerTextHeight - 8, contentBottom = footerY - 12;
    const { parcel_summary: parcels, disputes, as_of: updated } = operations;
    const countsByType = new Map(issueCategories.map(row => [row.issue_type, Number(row.count)]));
    const categories = DISPUTE_ISSUE_TYPES.map(({ value, label }) => ({ label, count: countsByType.get(value) || 0 }));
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
    function emptyChart(message, x, y, w, h) {
      text(message, x + 12, y + (h - 13) / 2, w - 24, { align: 'center', color: muted });
    }
    function pill(label, x, y, w, foreground, background, bold = false, wrap = false) {
      const size = 8.5;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
      const fit = Math.min(w, doc.widthOfString(label) + 14);
      const multiline = wrap && fit === w;
      const height = multiline ? doc.heightOfString(label, { width: fit - 14 }) + 8 : 17;
      doc.roundedRect(x, y, fit, height, 8.5).fill(background);
      if (multiline) doc.fillColor(foreground).text(label, x + 7, y + 4, { width: fit - 14 });
      else text(label, x + 7, y + 4, fit - 14, { size, color: foreground, bold });
    }
    function kpi(label, value, alert, x, y, w, h) {
      panel(x, y, w, h);
      text(label, x + 12, y + 12, w - 24, { size: 9.5, bold: true });
      text(number(value), x + 12, y + 29, w - 24, { size: 26, bold: true });
      if (alert) pill(alert, x + 12, y + 55, w - 24, alertRed, alertSoft, true, landscape);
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
      const labelSize = 8.5, inset = 4, panelPadding = 12;
      doc.font('Helvetica').fontSize(labelSize);
      const segmentWidth = Math.ceil(Math.max(...Object.values(groupLabel).map(label => doc.widthOfString(label)))) + 16;
      const controlWidth = segmentWidth * Object.keys(groupLabel).length + inset * 2;
      const controlX = x + w - panelPadding - 4 - controlWidth;
      text('Parcel Volume Trends', x + panelPadding, y + 12, controlX - x - panelPadding - 8, { size: headingSize, bold: true });
      doc.roundedRect(controlX, y + 8, controlWidth, 22, 5).fill(surface);
      Object.entries(groupLabel).forEach(([value, label], index) => {
        const active = value === trend.group, left = controlX + inset + index * segmentWidth;
        if (active) doc.roundedRect(left, y + 11, segmentWidth, 16, 4).fill(accentSoft);
        doc.font('Helvetica').fontSize(labelSize).fillColor(active ? accent : muted);
        doc.text(label, left + (segmentWidth - doc.widthOfString(label)) / 2, y + 19, { lineBreak: false, baseline: 'middle' });
      });
      const dates = analyticsDateRangeLabel(trend.range);
      text(`${dates} · ${number(trend.parcel_summary.registered)} registered · ${number(trend.parcel_summary.collected)} collected`, x + 12, y + 31, w - 24, { size: 9, color: muted });
      const rows = trend.registration_trend;
      if (!rows.some(row => row.registered || row.collected)) {
        emptyChart('No parcels were registered or collected in this period.', x, y + 47, w, h - 59);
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
      if (!totalIssues) {
        emptyChart('No issues were reported in this period.', x, y + 47, w, h - 59);
        return;
      }
      doc.font('Helvetica-Bold').fontSize(8.5);
      const countWidth = Math.ceil(Math.max(...categories.map(row => doc.widthOfString(number(row.count))))) + 2;
      const plotX = x + 134, plotWidth = w - 134 - 12 - 6 - countWidth, plotY = y + 48, plotHeight = h - 69;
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
        if (bar) doc.rect(plotX, center - 4, bar, 8).fill(blue);
        text(number(count), plotX + bar + 6, center - 5, countWidth, { size: 8.5, bold: true });
      });
    }
    function handlerLabel(label, cx, cy, color, size = 6.5) {
      doc.font('Helvetica-Bold').fontSize(size).fillColor(color);
      // Helvetica Bold capitals are 718 units high on a 1000-unit em.
      doc.text(label, cx - doc.widthOfString(label) / 2, cy + size * .718 / 2,
        { lineBreak: false, baseline: 'alphabetic' });
    }
    function handlerStack(handlers, x, y, w) {
      const count = Math.min(3, handlers.length) + Number(handlers.length > 3);
      if (!count) {
        doc.save().dash(1.4, { space: 1 }).circle(x + w / 2, y, 6).lineWidth(.8).strokeColor(muted).stroke().restore();
        handlerLabel('?', x + w / 2, y, muted, 8);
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
        handlerLabel(initials, cx, y, accent);
      });
      if (handlers.length > 3) {
        const cx = first + 3 * step;
        doc.circle(cx, y, 7).lineWidth(1).fillAndStroke(surface, '#ffffff');
        handlerLabel('+' + (handlers.length - 3), cx, y, muted);
      }
    }
    function unresolved(x, y, w, h) {
      panel(x, y, w, h);
      text('Top 5 Longest Unresolved Issues', x + 12, y + 12, w - 24, { size: headingSize, bold: true });
      const rows = disputes.action_items;
      if (!rows.length) {
        const bodyTop = y + 32, bodyHeight = h - 44;
        const artHeight = Math.min(54, Math.max(20, bodyHeight - 39));
        const artWidth = artHeight * 540 / 520;
        const top = bodyTop + Math.max(0, (bodyHeight - artHeight - 36) / 2);
        doc.image(emptyIssuesArt, x + (w - artWidth) / 2, top, { width: artWidth });
        text('No unresolved issues', x + 12, top + artHeight + 8, w - 24, { align: 'center', bold: true });
        text('Issues that need attention will appear here.', x + 12, top + artHeight + 23, w - 24, { size: 9, align: 'center', color: muted });
        return;
      }
      const headings = ['Issue category', 'Unit number', 'Open for', 'Status', 'Handler'];
      const columnWidths = [.29, .17, .15, .24, .15].map(share => (w - 24) * share);
      const offsets = columnWidths.map((_, i) => x + 12 + columnWidths.slice(0, i).reduce((a, b) => a + b, 0));
      const tableY = y + 38, bodyY = tableY + 18, rowHeight = Math.min(32, (h - 68) / 5);
      headings.forEach((label, i) => text(label, offsets[i] + 4, tableY, columnWidths[i] - 8,
        { size: 8, color: muted, align: i > 2 ? 'center' : 'left' }));
      rows.forEach((issue, index) => {
        const rowY = bodyY + index * rowHeight;
        rule(x + 12, rowY, x + w - 12, rowY);
        const middle = rowY + rowHeight / 2, valueY = middle - 5;
        text(ANALYTICS_ISSUES[issue.issue_type] || issue.issue_type, offsets[0] + 4, valueY, columnWidths[0] - 8, { size: 8.5 });
        text(issue.unit_reference || issue.parcel?.unit_full_code || '\u2014', offsets[1] + 4, valueY, columnWidths[1] - 8, { size: 8.5 });
        const elapsed = now - Date.parse(issue.created_at), age = elapsed >= 0 ? ageLabel(elapsed) : '\u2014';
        text(age, offsets[2] + 4, valueY, columnWidths[2] - 8, { size: 8.5 });
        if (elapsed > 7 * dayMs) doc.circle(offsets[2] + 9 + doc.widthOfString(age), middle - 1, 2).fill(alertDot);
        const status = DISPUTE_STATUS_LABELS[issue.status] || issue.status;
        const [foreground, background] = statusStyle[issue.status] || [muted, surface];
        doc.font('Helvetica-Bold').fontSize(7.5);
        const badgeWidth = Math.min(columnWidths[3] - 4, doc.widthOfString(status) + 8);
        const badgeX = offsets[3] + (columnWidths[3] - badgeWidth) / 2;
        doc.roundedRect(badgeX, middle - 7, badgeWidth, 14, 3).fill(background);
        text(status, badgeX + 2, middle - 4, badgeWidth - 4, { size: 7.5, color: foreground, align: 'center', bold: true });
        handlerStack(issue.handlers, offsets[4], middle, columnWidths[4]);
      });
      rule(x + 12, bodyY + rows.length * rowHeight, x + w - 12, bodyY + rows.length * rowHeight);
    }

    text(condominiumName, margin, 23, width, { size: 9, color: accent, bold: true });
    text(title, margin, 40, width * .58, { size: 22, bold: true });
    text('Last updated: ' + formatMalaysiaDateTime(updated), margin + width * .58, 48, width * .42, { size: 9, color: muted, align: 'right' });
    pill(room, margin, 68, width, accent, accentSoft);
    if (landscape) {
      const upper = 207, lowerY = top + upper + gap, lower = contentBottom - lowerY;
      metrics(margin, top, leftWidth, upper);
      volume(rightX, top, rightWidth, upper);
      categoryChart(margin, lowerY, leftWidth, lower);
      unresolved(rightX, lowerY, rightWidth, lower);
    } else {
      const heights = [160, 170, 137], spacing = 12;
      const volumeY = top + heights[0] + spacing;
      const categoryY = volumeY + heights[1] + spacing;
      const unresolvedY = categoryY + heights[2] + spacing;
      metrics(margin, top, width, heights[0]);
      volume(margin, volumeY, width, heights[1]);
      categoryChart(margin, categoryY, width, heights[2]);
      unresolved(margin, unresolvedY, width, contentBottom - unresolvedY);
    }
    rule(margin, footerY, margin + width, footerY);
    doc.font('Helvetica').fontSize(7.5).fillColor(muted);
    doc.text(footerLeft, margin, footerY + 8, { width: footerLeftWidth, lineGap: 1 });
    doc.text(footerRight, margin + footerLeftWidth + 16, footerY + 8,
      { width: footerRightWidth, lineGap: 1, align: 'right' });
    doc.end();
  });
}
