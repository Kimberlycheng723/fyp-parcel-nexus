import { malaysiaToday } from './adminDashboard.js';
import { condominiumFilenamePrefix } from './condominiumInformation.js';

export function csvExportFilename(section, filters = [], date = new Date()) {
  const labels = filters.filter(Boolean).map(value => String(value).replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const applied = labels.join('_').slice(0, 150).replace(/[.\s]+$/g, '');
  return `${condominiumFilenamePrefix()}_${section}${applied ? '_' + applied : ''}_${malaysiaToday(date)}.csv`;
}

export function dashboardPdfFilename(room = 'All Rooms', date = new Date()) {
  const roomName = room.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-');
  return `${condominiumFilenamePrefix()}_Management Summary_${roomName}_${malaysiaToday(date)}.pdf`;
}
