export function ResetEmailSentArt() {
  return <svg className="reset-email-sent-art" viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <linearGradient id="reset-envelope" x2="0" y2="1">
        <stop stopColor="#60a5fa" />
        <stop offset="1" stopColor="#2563eb" />
      </linearGradient>
      <linearGradient id="reset-envelope-front" x2="1" y2="1">
        <stop stopColor="#60a5fa" />
        <stop offset="1" stopColor="#1d4ed8" />
      </linearGradient>
      <linearGradient id="reset-paper" x2="0" y2="1">
        <stop stopColor="#fff" />
        <stop offset="1" stopColor="#dbeafe" />
      </linearGradient>
      <linearGradient id="reset-check" x2="0" y2="1">
        <stop stopColor="#8bd465" />
        <stop offset="1" stopColor="#469a36" />
      </linearGradient>
      <clipPath id="reset-envelope-clip">
        <path d="M24 24h64v65H24z" />
      </clipPath>
    </defs>
    <circle className="reset-email-disk" cx="60" cy="60" r="60" />
    <path fill="#1d4ed8" d="M21 56 49 32a10 10 0 0 1 13 0l29 24v32H21z" />
    <g clipPath="url(#reset-envelope-clip)">
      <g className="reset-email-letter">
        <rect x="29" y="39" width="54" height="46" rx="6" fill="url(#reset-paper)" />
        <path d="M40 52h32m-32 8h26" fill="none" stroke="#93c5fd" strokeWidth="3" strokeLinecap="round" />
      </g>
    </g>
    <path fill="url(#reset-envelope)" d="M21 56l30 19a8 8 0 0 0 10 0l30-19a8 8 0 0 1 2 6v25a8 8 0 0 1-8 8H27a8 8 0 0 1-8-8V62a8 8 0 0 1 2-6z" />
    <path fill="url(#reset-envelope-front)" d="m22 93 29-22 5 4 5-4 29 22a8 8 0 0 1-5 2H27a8 8 0 0 1-5-2z" />
    <g className="reset-email-rays" stroke="#2563eb" strokeWidth="4.5" strokeLinecap="round">
      <path d="m78 31 2-7" />
      <path d="m85 35 6-5" />
      <path d="m89 42 7-2" />
    </g>
    <g className="reset-email-check">
      <circle cx="83" cy="84" r="14" fill="url(#reset-check)" stroke="#fff" strokeWidth="2.5" />
      <path d="m78 84 3.5 3.5 6.5-7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>;
}
