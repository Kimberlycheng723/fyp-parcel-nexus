import { useId } from 'react';

export function PhotoUploadArtwork() {
  const id = useId();
  return <svg className="trace-upload-art" viewBox="0 0 116 84" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-paper`} x2="0" y2="1">
        <stop className="trace-upload-paper-top" />
        <stop offset="1" className="trace-upload-paper-bottom" />
      </linearGradient>
      <linearGradient id={`${id}-mountain`} x1="0" y1="0" x2="1" y2="1">
        <stop className="trace-upload-blue-top" />
        <stop offset="1" className="trace-upload-blue-bottom" />
      </linearGradient>
      <g id={`${id}-back`}>
        <rect x="36" y="8" width="44" height="60" rx="5" fill={`url(#${id}-paper)`} />
        <circle cx="48" cy="26" r="5" fill="currentColor" />
        <path d="M37 63 54 38q3-4 7 0l19 19v6a5 5 0 0 1-5 5H41q-4 0-4-5Z" fill="currentColor" />
      </g>
      <clipPath id={`${id}-front`}><rect x="31" y="3" width="54" height="72" rx="6" /></clipPath>
    </defs>
    <use href={`#${id}-back`} className="trace-upload-art-back is-left" />
    <use href={`#${id}-back`} className="trace-upload-art-back is-right" />
    <g clipPath={`url(#${id}-front)`}>
      <rect x="31" y="3" width="54" height="72" fill={`url(#${id}-paper)`} />
      <circle cx="46" cy="26" r="6" fill={`url(#${id}-mountain)`} />
      <path className="trace-upload-foothill" d="M31 53l10-9q4-4 9 0l14 13v18H31Z" />
      <path d="M31 75l25-34q4-6 10-1l19 17v18Z" fill={`url(#${id}-mountain)`} />
    </g>
  </svg>;
}
