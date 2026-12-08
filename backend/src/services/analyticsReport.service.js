import PDFDocument from 'pdfkit';
import { getAdminAnalytics } from './adminAnalytics.service.js';
import { REPORT_TYPES } from '../utils/adminAnalytics.js';
import { readCondominiumInformation } from './condominiumInformation.service.js';
import { condominiumFilenamePrefix } from '../utils/condominiumInformation.js';

const ink = '#1d2a4b', muted = '#526487', line = '#eeedf4', blue = '#4338ca', green = '#1f8a55', rose = '#b42318';
const number = value => Number(value || 0).toLocaleString('en-MY', { maximumFractionDigits: 1 });
const duration = value => {
  if (value === null) return 'Not recorded';
  const amount = value < 24 ? value : value / 24, unit = value < 24 ? 'hour' : 'day';
  return number(amount) + ' ' + unit + (Math.round(amount * 10) / 10 === 1 ? '' : 's');
};
const dateTime = value => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export async function generateAnalyticsReport({ requester, filters = {} }) {
  const type = filters.report_type ?? 'full';
  if (!Object.hasOwn(REPORT_TYPES, type) || typeof type !== 'string') return { error: 'INVALID_REPORT_TYPE' };
  const format = filters.format ?? 'pdf';
  if (!['pdf','csv'].includes(format)) return { error: 'INVALID_REPORT_FORMAT' };
  const orientation = filters.orientation ?? 'portrait';
  if (format === 'pdf' && !['portrait', 'landscape'].includes(orientation)) return { error: 'INVALID_REPORT_ORIENTATION' };
  const data = await getAdminAnalytics({ requester, filters });
  if (data.error) return data;
  const { name } = await readCondominiumInformation();
  const content = format === 'csv' ? Buffer.from(renderAnalyticsCsv(data),'utf8') : await renderAnalyticsPdf(data, type, orientation, name);
  return { content, contentType: format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
    filename: `${condominiumFilenamePrefix(name)}-${type === 'disputes' ? 'issues' : type}-report-${data.range.from}-to-${data.range.to}.${format}`,
    exportDetails: { dataset: REPORT_TYPES[type], format: format.toUpperCase(), filters: [`${data.range.from} to ${data.range.to}`, data.room.name] } };
}

export function renderAnalyticsCsv(data) {
  const rows = [['Chart','Category','Series','Value','Unit','From','To','Parcel room','Updated','Scope']];
  const add = (chart, category, series, value, unit='parcels', scope='Selected period') => rows.push([chart,category,series,value ?? '',unit,data.range.from,data.range.to,data.room.name,new Date(data.as_of).toISOString(),scope]);
  for (const row of data.registration_trend) for (const [field,label] of [['registered','Registered'],['collected','Collected']]) add('Parcel activity',row.key,label,row[field]);
  for (const row of data.busiest_hours) for (const [field,label] of [['registered','Registered'],['collected','Collected']]) add('Busiest hours',row.label,label,row[field]);
  for (const row of data.collection_time.buckets) add('Time to collection',row.label,'Collected',row.count);
  add('Time to collection','Median','',data.collection_time.median_days,'days');
  add('Time to collection','Collected on time','',data.collection_time.on_time_rate,'%');
  add('Time to collection','Collected within a day','',data.collection_time.within_day_rate,'%');
  for (const row of data.overdue_duration) add('Overdue parcels',row.label,'Uncollected',row.count,'parcels','Current state; date range does not apply');
  for (const row of data.parcels_by_courier) add('Parcels by courier',row.label,'Registered',row.count);
  for (const row of data.dispute_issues) add('Issues by type',row.label,'Reported',row.count,'issues');
  for (const [key,label,unit] of [['reported','Reported','issues'],['resolved','Closed','issues'],['median_resolution_days','Median resolution time','days'],['issues_per_100','Issues per 100 parcels','issues per 100 parcels']]) add('Issue summary',label,'',data.dispute_summary[key],unit);
  const cell = value => '"' + String(value ?? '').replace(/^[\s]*[=+@-]/,match => "'" + match).replaceAll('"','""') + '"';
  return '\ufeff' + rows.map(row=>row.map(cell).join(',')).join('\r\n');
}

export function renderAnalyticsPdf(data, type = 'full', orientation = 'portrait', condominiumName = 'GEMS Residences') {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: orientation, margin: 42, bufferPages: true, info: { Title: REPORT_TYPES[type], Author: condominiumName } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    const width = doc.page.width - 84;
    const landscape = orientation === 'landscape';
    const layout = landscape
      ? { titleY: 55, rangeY: 83, sectionY: 110, dividerY: 132, chartY: 150, secondaryY: 332, plotOffset: 52, plotHeight: 102, rowHeight: 22, barHeight: 14, parcelFactsY: 345, overdueFactsY: 330, issueFactsY: 386 }
      : { titleY: 62, rangeY: 94, sectionY: 128, dividerY: 150, chartY: 175, secondaryY: 465, plotOffset: 65, plotHeight: 155, rowHeight: 29, barHeight: 16, parcelFactsY: 480, overdueFactsY: 450, issueFactsY: 530 };
    const footerY = doc.page.height - 57;
    const courierPageSize = Math.min(15, Math.floor((footerY - 14 - layout.chartY - layout.plotOffset) / layout.rowHeight));
    function text(value, x, y, size = 10, color = ink, options = {}) {
      doc.fillColor(color).font('Helvetica').fontSize(size).text(String(value), x, y, { width, lineBreak: false, ...options });
    }
    function page(section, first = false) {
      if (!first) doc.addPage();
      text(condominiumName, 42, 36, 12, blue, { ellipsis: true }); text(REPORT_TYPES[type], 42, layout.titleY, 22);
      text(`${data.range.from} to ${data.range.to} | ${data.room.name}`, 42, layout.rangeY, 10, muted, { lineBreak: true, height: 28, ellipsis: true });
      text(section, 42, layout.sectionY, 13); doc.moveTo(42, layout.dividerY).lineTo(42 + width, layout.dividerY).strokeColor(line).stroke();
    }
    function heading(title, subtitle, y) { text(title, 42, y, 14); text(subtitle, 42, y + 23, 9, muted, { width, lineBreak: true, height: 30 }); }
    function chart(title, subtitle, rows, field, y, { horizontal = false, color = blue, asLine = false, series, total = rows.reduce((sum,row)=>sum+Number(row[field]||0),0) } = {}) {
      heading(title, subtitle, y);
      const top = y + layout.plotOffset;
      if (total < 10) { text(total ? 'Not enough data yet (fewer than 10 records).' : 'No records for this selection.',42,top+5,11,muted); return; }
      const left = horizontal ? 182 : 76, plotWidth = 42 + width - left - 25, height = layout.plotHeight;
      const fields = series || [{field,color}];
      const observed = Math.max(4, ...rows.flatMap(row => fields.map(item=>Number(row[item.field])||0)));
      const max = Math.ceil(observed / 4) * 4;
      if (horizontal) {
        rows.forEach((row, index) => {
          const rowY = top + index * layout.rowHeight;
          text(row.label, 42, rowY + 3, 9, muted, { width: 134, ellipsis: true });
          const barWidth = Number(row[field] || 0) / max * (plotWidth - 30);
          if (barWidth) doc.roundedRect(left, rowY, barWidth, layout.barHeight, 4).fill(row.late ? rose : color);
          text(number(row[field]), left + barWidth + 6, rowY + 3, 9, ink, { width: 35 });
        });
      } else {
        for (let tick = 0; tick <= 4; tick++) {
          const gridY = top + height - tick / 4 * height;
          doc.moveTo(left, gridY).lineTo(left + plotWidth, gridY).lineWidth(.5).strokeColor(line).stroke();
          text(number(max * tick / 4), 42, gridY - 4, 8, muted, { width: 28, align: 'right' });
        }
        for (const [seriesIndex,item] of fields.entries()) {
        let previous = null;
        rows.forEach((row, index) => {
          const step = plotWidth / Math.max(1, rows.length), x = left + step * (index + .5);
          const value = row[item.field], pointY = top + height - Number(value || 0) / max * height;
          if (value !== null && value !== undefined) {
            if (asLine) {
              if (previous) doc.moveTo(previous[0], previous[1]).lineTo(x, pointY).lineWidth(2).strokeColor(item.color).stroke();
              previous = [x, pointY];
            } else {
              const groupWidth = Math.min(42,step*.8), barWidth = groupWidth/fields.length-2;
              if (value) doc.roundedRect(x-groupWidth/2+seriesIndex*(barWidth+2),pointY,barWidth,top+height-pointY,2).fill(item.color);
            }
          } else previous = null;
          if (seriesIndex === 0 && (index % Math.max(1, Math.ceil(rows.length / 6)) === 0 || index === rows.length - 1)) text(row.short_label || row.label, x - 30, top + height + 10, 7, muted, { width: 60, align: 'center', ellipsis: true });
        });
        }
      }
    }
    function facts(rows, y) {
      rows.forEach(([label, value], index) => {
        const rowY = y + index * 32;
        text(label, 42, rowY, 10, muted, { width: width - 135 }); text(value, 42 + width - 130, rowY, 11, ink, { width: 130, align: 'right' });
        doc.moveTo(42, rowY + 22).lineTo(42 + width, rowY + 22).lineWidth(.5).strokeColor(line).stroke();
      });
    }
    const both = [{field:'registered',color:blue},{field:'collected',color:green}];
    const pct = value => value === null ? 'Not recorded' : number(value) + '%';
    const dayValue = value => value === null ? 'Not recorded' : number(value) + (Math.round(value * 10) / 10 === 1 ? ' day' : ' days');
    const parcelTotal = data.parcel_summary.registered + data.parcel_summary.collected;
    let first = true;
    if (type !== 'disputes') {
      page('Parcel activity',first);first=false;
      chart('Parcel activity','Registered (purple) and collected (green); ' + data.group + ' totals.',data.registration_trend,'registered',layout.chartY,{asLine:true,series:both,total:parcelTotal});
      facts([['Parcels registered',number(data.parcel_summary.registered)],['Parcels collected',number(data.parcel_summary.collected)],['Busiest registration day',data.activity_peak ? data.activity_peak.date + ' (' + number(data.activity_peak.registered) + ')' : 'Not recorded']],layout.parcelFactsY);
      page('Daily operations');
      chart('Busiest hours','Registered (purple) and collected (green) in 2-hour blocks, Malaysia time.',data.busiest_hours,'registered',layout.chartY,{series:both,total:parcelTotal});
      chart('Time to collection','Registration to collection; calendar-day buckets. Median: ' + dayValue(data.collection_time.median_days) + '. On time: ' + pct(data.collection_time.on_time_rate) + '.',data.collection_time.buckets.map((row,index)=>({...row,late:index===4})),'count',layout.secondaryY,{horizontal:true,total:data.collection_time.samples});
      page('Current overdue parcels');
      chart('Overdue parcels','Current uncollected backlog; room filter only. Uses saved collection deadlines, including reassignment resets.',data.overdue_duration,'count',layout.chartY,{horizontal:true,color:rose});
      facts([['Total overdue',number(data.overdue_duration.reduce((sum,row)=>sum+row.count,0))],['More than 30 days past deadline',number(data.overdue_duration.slice(2).reduce((sum,row)=>sum+row.count,0))]],layout.overdueFactsY);
      const couriers=data.parcels_by_courier;
      for(let offset=0;offset<Math.max(1,couriers.length);offset+=courierPageSize){
        page(offset ? 'Parcels by courier (continued)' : 'Parcels by courier');
        chart('Parcels by courier','Registered parcels by delivery company, largest first.',couriers.slice(offset,offset+courierPageSize),'count',layout.chartY,{horizontal:true,total:data.parcel_summary.registered});
      }
    }
    if (type !== 'parcels') {
      page('Issue analysis',first);
      chart('Issues by type','Reported in the selected period. Categories with zero reports are retained.',data.dispute_issues,'count',layout.chartY,{horizontal:true,total:data.dispute_summary.reported});
      heading('Issue summary','Closed cases use their closure date, including older cases reported before this period.',layout.secondaryY);
      facts([['Reported',number(data.dispute_summary.reported)],['Closed',number(data.dispute_summary.resolved)],['Median resolution time',data.dispute_summary.resolved>=10 ? dayValue(data.dispute_summary.median_resolution_days) : 'Not enough data yet'],['Issues per 100 registered parcels',data.dispute_summary.issues_per_100 === null ? 'Not recorded' : number(data.dispute_summary.issues_per_100)]],layout.issueFactsY);
    }
    const pages = doc.bufferedPageRange();
    for (let index = pages.start; index < pages.start + pages.count; index++) {
      doc.switchToPage(index);
      text('Generated ' + dateTime(data.as_of) + ' MYT', 42, footerY, 8, muted, { width: width - 80 });
      text(`${index + 1} / ${pages.count}`, 42 + width - 65, footerY, 8, muted, { width: 65, align: 'right' });
    }
    doc.end();
  });
}
