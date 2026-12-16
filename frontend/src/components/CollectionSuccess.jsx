import { Check } from 'lucide-react';
import { useId } from 'react';

export function CollectionSuccess({ onBack }) {
  const id = useId();
  const paint = name => `url(#${id}-${name})`;

  return <section className="collection-result-page collection-completed-page" aria-labelledby="collection-completed-title">
    <div className="collection-result-content">
      <div className="collection-result-art collection-success-art" aria-hidden="true">
        <svg viewBox="0 0 300 220" focusable="false">
          <defs>
            <linearGradient id={`${id}-front`} x2=".8" y2="1">
              <stop stopColor="#FFD19A" /><stop offset="1" stopColor="#F2B16D" />
            </linearGradient>
            <linearGradient id={`${id}-side`} x2="1" y2=".65">
              <stop stopColor="#CD8D4C" /><stop offset="1" stopColor="#E9AB6B" />
            </linearGradient>
            <linearGradient id={`${id}-lid`} x2=".4" y2="1">
              <stop stopColor="#FFE2BC" /><stop offset="1" stopColor="#FFC080" />
            </linearGradient>
            <radialGradient id={`${id}-shadow`}>
              <stop stopColor="var(--workspace-icon-accent)" stopOpacity=".34" />
              <stop offset="1" stopColor="var(--workspace-icon-accent)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${id}-glow`} cy=".78">
              <stop stopColor="#FFFDF2" /><stop offset=".4" stopColor="#FFF3BB" stopOpacity=".94" />
              <stop offset="1" stopColor="#FFE179" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path className="collection-success-cloud" d="M40 179C2 165 7 127 42 110C52 102 66 100 78 94C101 70 137 66 166 76C184 79 198 91 201 106C235 105 249 114 253 132C289 143 298 171 273 188C253 201 73 200 40 179Z" />
          <ellipse cx="155" cy="197" rx="113" ry="15" fill={paint('shadow')} />
          <path fill="#BA7A42" d="M72 123L113 100L235 106L197 130Z" />
          <ellipse className="collection-success-glow" cx="155" cy="113" rx="79" ry="61" fill={paint('glow')} />
          <path className="collection-success-light" d="M115 91l-16-21m54 16-1-28m38 33 14-24" fill="none" stroke="#FFD05A" strokeWidth="5" strokeLinecap="round" />
          <path fill={paint('front')} stroke="#E9AA65" strokeWidth="1.5" d="M72 123L197 130V196Q197 204 190 204L80 200Q72 200 72 193Z" />
          <path fill={paint('side')} stroke="#D89857" strokeWidth="1.5" d="M197 130L235 106V183Q235 187 231 189L197 202Z" />
          <path fill="none" stroke="#FFE0B7" strokeWidth="1.5" d="M76 131v60q0 5 5 5" opacity=".65" />
          <g className="collection-success-flap is-left">
            <path fill={paint('lid')} stroke="#E9AA65" strokeWidth="1.5" strokeLinejoin="round" d="M72 123L113 100L89 92Q86 91 83 93L44 113Q40 116 45 118L72 131Z" />
            <path fill="#D99451" opacity=".58" d="M45 117L75 119L105 98L113 100L72 131Z" />
          </g>
          <g className="collection-success-flap is-right">
            <path fill={paint('lid')} stroke="#E9AA65" strokeWidth="1.5" strokeLinejoin="round" d="M197 130L235 106L242 100Q245 99 248 101L263 111Q268 114 264 117L228 143Q224 146 220 143Z" />
            <path fill="none" stroke="#FFE0B7" strokeWidth="1.5" d="M204 131l40-28" opacity=".72" />
          </g>
          <g className="collection-success-lid">
            <path fill={paint('lid')} stroke="#E9AA65" strokeWidth="2" strokeLinejoin="round" d="M72 123L111 101Q113 100 117 100L229 105Q235 105 235 108L197 130Z" />
            <path fill="#CF914F" d="m119 125 37-23 24 1-34 24v18q0 3-3 3l-21-1q-3 0-3-3Z" />
            <path d="m76 124 119 6" stroke="#FFF3D8" />
          </g>
          <rect x="146" y="165" width="43" height="27" rx="4" fill="#FFFCF5" />
          <path d="M153 170v17m6-17v17m7-17v17m6-17v17m6-17v17m5-17v17" stroke="#384875" strokeWidth="2.8" />
          <path className="collection-success-sealed-rays" d="m237 85 6-15m6 22 13-12m-7 23 16-4" fill="none" stroke="#FFC400" strokeWidth="5.5" strokeLinecap="round" />
          <path className="collection-success-confirm-rays" d="m88 64-9-13m-3 27-16-6m159-8 10-13m2 27 16-6" fill="none" stroke="#FFC400" strokeWidth="5.5" strokeLinecap="round" />
          <g className="collection-success-burst">
            <path d="m48 85 13 6m157-42 9-12" fill="none" stroke="#FFC400" strokeWidth="6" strokeLinecap="round" />
            <path d="m75 55 9 10m155 9 9-7" fill="none" stroke="var(--workspace-accent)" strokeWidth="6" strokeLinecap="round" />
            <path d="m61 68 6 4m179 21 12-5" fill="none" stroke="var(--workspace-status-collected)" strokeWidth="5" strokeLinecap="round" />
          </g>
          <path className="collection-success-stars" fill="#FFC400" d="M70 55Q73 55 74 62Q75 67 83 69Q88 71 83 73Q75 75 74 81Q72 88 70 88Q68 88 66 81Q65 75 57 73Q52 71 57 69Q65 67 66 62Q67 55 70 55ZM239 65Q242 65 243 72Q244 77 252 79Q257 81 252 83Q244 85 243 91Q241 98 239 98Q237 98 235 91Q234 85 226 83Q221 81 226 79Q234 77 235 72Q236 65 239 65Z" />
        </svg>
        <span className="collection-success-check"><Check size={35} strokeWidth={3.5} /></span>
      </div>
      <div role="status">
        <h1 id="collection-completed-title">Collection Confirmed!</h1>
        <p>Your selected parcels have been successfully collected.</p>
      </div>
      <button className="collection-result-home" type="button" onClick={onBack}>Back to Home</button>
    </div>
  </section>;
}
