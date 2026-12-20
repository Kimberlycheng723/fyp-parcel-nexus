import { Barcode, Building2, Camera, Check, ClipboardList, Clock3, FileText, MessageSquare, Package, ScanLine, Settings2, Users } from 'lucide-react';
import { DemoParcelNotice, DemoQrPattern } from './DemoParcelPreview.jsx';
import { ResidentCollectionCountdown } from '../collection/ResidentCollectionSummary.jsx';

const scenes = {
  'register-details': [ScanLine, 'parcel'],
  'feature-verification': [Check, 'pass'],
  'feature-lens': [Camera, 'parcel'],
  'feature-overdue': [Clock3, 'list'],
  'feature-issue-handling': [MessageSquare, 'list'],
  'feature-parcels': [Package, 'list'],
  'feature-settings': [Settings2, 'settings'],
  'feature-accounts': [Users, 'list'],
  'feature-reports': [FileText, 'chart'],
  'feature-audit': [ClipboardList, 'audit'],
};

const demoCells = 'M130 68h7v7h-7z M147 68h5v12h-5z M132 84h10v5h-10z M146 87h12v5h-12z M153 76h5v7h-5z M126 76h5v7h-5z';

// Real screens with demo data for each feature card.
const screens = {
  'feature-notifications': ['notifications', 'Resident notifications list with parcel and issue updates'],
  'feature-pickup': ['pickup', 'Resident QR pickup pass on a phone with its expiry countdown'],
  'feature-proof': ['proof', 'Resident collection screen with each parcel’s photo and barcode checks'],
  'feature-issue': ['issue', 'Report an issue form with the issue type, parcel and description'],
  'feature-assistant': ['assistant', 'Parcy on mobile, with the robot above four quick questions'],
  'register-details': ['register', 'Register New Parcel screen with parcel room, courier and parcel details'],
  'feature-verification': ['verification', 'Guard collection verification with barcode scanning and verified parcels'],
  'feature-lens': ['lens', 'Parcel Lens with options to take or upload a photo'],
  'feature-overdue': ['overdue', 'Parcel list filtered to overdue parcels'],
  'feature-issue-handling': ['issue-handling', 'Issues board with new, in review and escalated issues'],
  'feature-parcels': ['parcels', 'Parcel list with tracking numbers, couriers, rooms and statuses'],
  'feature-settings': ['settings', 'System Configuration with the condominium name and management email'],
  'feature-accounts': ['accounts', 'Accounts list with staff names, statuses and creation dates'],
  'feature-reports': ['reports', 'Management dashboard with parcel trends and unresolved issues'],
  'feature-audit': ['audit', 'Audit Trail list of account and sign-in actions'],
};

export function LandingFeatureArt({ preview }) {
  if (screens[preview]) {
    const [file, alt] = screens[preview];
    return <img className={`pn-feature-shot${file === 'assistant' ? ' pn-feature-shot-portrait' : ''}`}
      src={`/landing/features/${file}.jpg`} alt={alt} width="1440" height="900" loading="lazy" />;
  }
  if (preview === 'feature-issue') return <img className="pn-feature-issue-view"
    src="/landing/issue-report-demo.jpg" alt="Demo missing-parcel report showing the parcel details and description" loading="lazy" />;
  if (preview === 'feature-assistant') return <img className="pn-feature-robot"
    src="/landing/assistant-robot.png" alt="Parcel Nexus Parcy robot" width="336" height="336" loading="lazy" />;
  if (preview === 'feature-notifications') return <div className="pn-feature-notice" aria-hidden="true">
    <DemoParcelNotice title="Parcel ready for collection" detail="Ready at Parcel Room A." />
  </div>;
  if (preview === 'feature-pickup') return <div className="pn-feature-pass" aria-hidden="true">
    <div className="pn-feature-qr"><DemoQrPattern /><span>DEMO</span></div>
    <ResidentCollectionCountdown secondsLeft={116} />
  </div>;
  if (preview === 'feature-proof') return <div className="pn-feature-proof" aria-hidden="true">
    <strong>Parcel Collection</strong>
    <div className="pn-proof-progress"><b>1 of 1 parcel ready</b><span><Check size={13} /> Verified</span></div>
    <div className="pn-proof-parcel">
      <span>Parcel Room A · 1 parcel</span>
      <b>DEMO-JT-001</b>
      <div className="pn-proof-details">
        <img src="/landing/demo-parcel-photo.jpg" alt="" width="58" height="58" />
        <div><span>J&amp;T Express</span><span><Barcode size={13} /> Barcode matched</span><span><Camera size={13} /> Photo recorded</span></div>
      </div>
    </div>
  </div>;
  const [Icon, scene] = scenes[preview];
  const isPass = scene === 'pass';
  const isPanel = ['list', 'settings', 'chart', 'audit'].includes(scene);

  return <svg className="pn-feature-art" viewBox="0 0 280 196" aria-hidden="true">
    <rect className="pn-fa-shadow" x="54" y="153" width="172" height="6" rx="3" />
    {isPanel && <g>
      <rect className="pn-fa-paper" x="54" y="40" width="172" height="113" rx="8" />
      <path className="pn-fa-line" d="M54 63h172" />
      <path className="pn-fa-accent" d="M68 52h4m5 0h4m5 0h4" />
    </g>}
    {isPass && <g>
      <rect className="pn-fa-paper" x="104" y="24" width="72" height="128" rx="10" />
      <path className="pn-fa-accent" d="M129 35h22m-18 106h14" />
      <rect className="pn-fa-soft" x="117" y="57" width="46" height="46" rx="5" />
      <path className="pn-fa-modules" d={demoCells} />
      <text className="pn-fa-demo" x="140" y="119" textAnchor="middle">DEMO</text>
    </g>}
    {scene === 'parcel' && <g>
      <path className="pn-fa-box" d="m91 77 49-23 49 23v48l-49 23-49-23z" />
      <path className="pn-fa-box-edge" d="m91 77 49 23 49-23m-49 23v48m-25-82 49 23v14" />
      <path className="pn-fa-accent" d="M75 78V62h17m96 0h17v16m0 43v16h-17m-96 0H75v-16M82 108h116" />
    </g>}
    {scene === 'list' && [80, 105, 130].map(y => <g key={y}>
      <rect className="pn-fa-soft" x="68" y={y - 7} width="14" height="14" rx="3" />
      <path className="pn-fa-line" d={`M91 ${y}h65`} />
      <rect className="pn-fa-soft" x="170" y={y - 5} width="28" height="10" rx="4" />
    </g>)}
    {scene === 'settings' && <g>
      <rect className="pn-fa-soft" x="69" y="74" width="55" height="61" rx="5" />
      <Building2 x="82" y="87" size="29" className="pn-fa-accent" />
      <path className="pn-fa-line" d="M137 85h61m-61 18h61m-61 18h61" />
      <path className="pn-fa-accent" d="M151 81v8m32 10v8m-23 10v8" />
    </g>}
    {scene === 'chart' && <g>
      <path className="pn-fa-line" d="M72 76v59h128m-128-39h128m-128 19h128" />
      <path className="pn-fa-accent" d="m79 125 22-16 22 4 24-25 23 12 26-23" />
      <path className="pn-fa-positive" d="m79 131 22-8 22 4 24-14 23 4 26-17" />
    </g>}
    {scene === 'audit' && <g>
      <path className="pn-fa-line" d="M78 81v52m15-50h96m-96 22h74m-74 22h87" />
      {[83, 105, 127].map(y => <rect key={y} className="pn-fa-soft" x="73" y={y - 5} width="10" height="10" rx="3" />)}
    </g>}
    <rect className="pn-fa-badge" x="192" y="28" width="41" height="41" rx="8" />
    <Icon x="202" y="38" size="21" className="pn-fa-badge-icon" />
  </svg>;
}
