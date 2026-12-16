import { Bell } from 'lucide-react';

// Two finder patterns and no encoded payload make this a decorative QR preview.
const cells = [];
for (const x of [1, 22]) cells.push([x, 1, 7, 1], [x, 7, 7, 1], [x, 2, 1, 5], [x + 6, 2, 1, 5], [x + 2, 3, 3, 3]);
for (let y = 1; y <= 28; y++) for (let x = 1; x <= 28; x++) {
  if (y < 9 && (x < 9 || x > 20)) continue;
  if ((x * 19 + y * 13 + x * y * 3) % 11 < 5) cells.push([x, y, 1, 1]);
}

export function DemoQrPattern({ id }) {
  return <svg id={id} viewBox="0 0 30 30" aria-hidden="true">{cells.map(([x, y, width, height], index) => (
    <rect key={index} x={x} y={y} width={width} height={height} />
  ))}</svg>;
}

export function DemoParcelNotice({ title, detail }) {
  return <div className="pr-notification-float">
    <div className="pr-notification-top"><span className="pr-little-brand"><Bell />Parcel Nexus</span><small>Just now</small></div>
    <strong data-preview-notice-title>{title}</strong>
    <p data-preview-notice-body>{detail}</p>
  </div>;
}
