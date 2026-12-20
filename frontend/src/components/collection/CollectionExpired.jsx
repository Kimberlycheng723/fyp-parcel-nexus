import { Check, X } from 'lucide-react';

export function CollectionExpired({ onBack, cancelled = false }) {
  return <section className="collection-result-page collection-expired-page" aria-labelledby="collection-expired-title">
    <div className="collection-result-content">
      <div className="collection-result-art" aria-hidden="true">
        <svg viewBox="0 0 300 220" focusable="false">
          <path className="collection-success-cloud" d="M61 187C15 183 10 138 49 124C52 99 83 87 107 93C127 52 171 54 194 76C218 73 239 90 243 115C287 125 294 172 256 188Z" />
          <ellipse className="collection-success-cloud" cx="152" cy="193" rx="113" ry="15" />
          <g transform="rotate(-8 134 114)">
            <rect x="67" y="48" width="128" height="145" rx="15" fill="var(--workspace-icon-accent)" />
            <rect x="72" y="44" width="128" height="145" rx="15" fill="var(--workspace-accent-soft)" />
            <rect x="81" y="52" width="110" height="128" rx="9" fill="var(--workspace-surface)" />
            <path d="M122 43V36a12 12 0 0 1 24 0v7" fill="none" stroke="var(--workspace-icon-accent)" strokeWidth="7" opacity=".6" />
            <rect x="107" y="38" width="55" height="19" rx="5" fill="var(--workspace-icon-accent)" />
            <g className="collection-expired-checklist" fill="none" stroke="var(--workspace-icon-accent)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M99 76h16v16H99zM99 103h16v16H99zM99 130h16v16H99zM124 77h51m-51 9h32m-32 18h51m-51 9h31m-31 18h37m-37 9h26" />
              <Check x="99" y="72" size={19} stroke="var(--workspace-icon-accent)" />
              <Check x="99" y="99" size={19} stroke="var(--workspace-icon-accent)" />
            </g>
            <g className="collection-expired-dial" fill="none" stroke="var(--workspace-status-overdue)" strokeLinecap="round">
              <circle className="collection-expired-ring" cx="135" cy="108" r="32" pathLength="1" strokeWidth="5" />
              <X x="120" y="93" size={30} stroke="var(--workspace-status-overdue)" strokeWidth={3} />
            </g>
            <g className="collection-expired-mark">
              <circle cx="135" cy="108" r="29" fill="var(--workspace-status-overdue)" />
              <X x="119" y="92" size={32} stroke="var(--workspace-canvas)" strokeWidth={3.5} />
            </g>
          </g>
          <path className="collection-expired-rays" d="m212 51 6-12m5 21 14-9m-10 20 13-1" fill="none" stroke="var(--workspace-status-overdue)" strokeWidth="4" strokeLinecap="round" />
          <g transform="translate(14 2)">
            <path fill="#FFDBA9" d="m136 139 65-22 49 18-65 24Z" />
            <path fill="#FFC58A" d="m136 139 49 20v49l-45-16q-4-1-4-6Z" />
            <path fill="#E7A566" d="m185 159 65-24v49q0 4-5 6l-60 18Z" />
            <path fill="#CE9258" d="m154 146 66-22 12 4-67 23v15l-11-4Z" />
            <g transform="translate(196 172) skewY(-17)">
              <rect width="38" height="23" rx="3" fill="#FFF9EF" />
              <path d="M6 5v13m5-13v13m5-13v13m5-13v13m5-13v13m5-13v13" stroke="#344358" strokeWidth="2.5" />
            </g>
          </g>
        </svg>
      </div>
      <div role="status">
        <h1 id="collection-expired-title">Verification session {cancelled ? 'cancelled' : 'expired'}</h1>
        <p>Your parcels have not been collected.<br />
          <span>Return to My Parcels to generate</span>{' '}<br className="collection-expired-mobile-break" />
          <span>a new QR code and start again.</span>
        </p>
      </div>
      <button className="collection-result-home" type="button" onClick={onBack}>Back to My Parcels</button>
    </div>
  </section>;
}
