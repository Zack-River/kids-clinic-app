/** The giraffe's face, on a 40 by 40 square. */
export const Head = () => (
  <>
    <path d="M15 13V6M25 13V6" stroke="#ffb491" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="15" cy="5.5" r="2.4" fill="#ff8a65" />
    <circle cx="25" cy="5.5" r="2.4" fill="#ff8a65" />
    <ellipse cx="8.5" cy="15.5" rx="5" ry="2.8" fill="#ffd2bd" transform="rotate(18 8.5 15.5)" />
    <ellipse cx="31.5" cy="15.5" rx="5" ry="2.8" fill="#ffd2bd" transform="rotate(-18 31.5 15.5)" />
    <path d="M12 14c0-5 16-5 16 0l-1.5 12h-13z" fill="#ffb491" />
    <ellipse cx="20" cy="13.4" rx="3.2" ry="2.1" fill="#ec6f45" />
    <ellipse cx="20" cy="28" rx="9.5" ry="6.8" fill="#fff6f1" />
    <circle cx="15.8" cy="18" r="1.9" fill="#12302f" />
    <circle cx="24.2" cy="18" r="1.9" fill="#12302f" />
    <circle cx="17" cy="27" r="1" fill="#8a3d12" />
    <circle cx="23" cy="27" r="1" fill="#8a3d12" />
    <path d="M16.5 30.500q3.5 2.6 7 0" fill="none" stroke="#8a3d12" strokeWidth="1.3" strokeLinecap="round" />
  </>
);

/** The clinic's sign: a giraffe that looks at you. */
export const Mark = () => (
  <svg className="mark" viewBox="0 0 40 40" aria-hidden="true">
    <rect width="40" height="40" rx="12" style={{ fill: 'var(--main)' }} />
    <Head />
  </svg>
);

const spots = [
  'M182 236q20-14 34 4t-6 30q-26 6-32-10t4-24z',
  'M214 306q24-10 34 10t-10 30q-26 2-30-14t6-26z',
  'M168 336q18-8 26 10t-10 28q-22 0-24-14t8-24z',
  'M196 398q26-12 38 10t-10 34q-30 4-36-16t8-28z',
  'M244 402q20-4 28 14t-12 26q-18 0-22-14t6-26z',
  'M150 448q22-10 32 12t-10 32q-24 2-30-16t8-28z',
  'M208 474q30-12 42 12t-12 36q-32 4-38-18t8-30z',
];

/** A patient is measured beside a giraffe. It decorates, so screen readers pass over it. */
export const Giraffe = () => (
  <svg className="giraffe" viewBox="0 0 440 560" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <defs>
      <clipPath id="giraffe-neck">
        <path d="M128 560C146 430 166 300 172 166L240 166C244 300 262 430 292 560Z" />
      </clipPath>
    </defs>
    <path
      d="M-900 560V500Q-300 540 0 520Q110 476 230 506T440 492Q800 440 2400 500V560Z"
      style={{ fill: 'var(--main-dark)' }}
    />
    <rect x="26" y="40" width="56" height="484" rx="10" fill="#ffe4da" />
    <path d="M72 40h10v484H72z" fill="#ffcdb8" />
    {Array.from({ length: 23 }, (_, index) => (
      <path
        key={index}
        d={`M26 ${64 + index * 20}h${index % 5 ? 12 : 24}`}
        stroke="#8a3d12"
        strokeWidth={index % 5 ? 2 : 3}
      />
    ))}
    {[140, 120, 100, 80, 60].map((height, index) => (
      <text key={height} x="54" y={84 + index * 100} fontSize="15" fontWeight="600" fill="#8a3d12">
        {height}
      </text>
    ))}
    <path
      d="M164 190C158 300 144 420 122 540"
      stroke="#c94f28"
      strokeWidth="20"
      strokeLinecap="round"
      strokeDasharray="14 9"
      fill="none"
    />
    <g clipPath="url(#giraffe-neck)">
      <path d="M100 150h220v410H100z" fill="#ffb491" />
      {spots.map((spot) => (
        <path key={spot} d={spot} fill="#ec6f45" />
      ))}
      <path d="M226 150c4 140 18 280 44 410h60V150z" fill="#c94f28" opacity="0.16" />
    </g>
    <path d="M194 104L186 58M222 100L224 54" stroke="#ffb491" strokeWidth="12" strokeLinecap="round" />
    <circle cx="185" cy="52" r="12" fill="#c94f28" />
    <circle cx="224" cy="47" r="12" fill="#c94f28" />
    <path d="M176 122C146 96 122 104 112 118C126 140 152 146 178 138Z" fill="#ffb491" />
    <path d="M168 124C150 112 136 112 126 119C138 131 152 134 170 132Z" fill="#ec6f45" />
    <path
      d="M166 176C152 124 184 90 226 94C266 98 328 126 334 162C338 192 302 200 268 194C236 208 182 212 166 176Z"
      fill="#ffb491"
    />
    <path d="M272 122C304 130 332 146 334 164C337 192 304 200 270 194C252 176 254 138 272 122Z" fill="#ffe4da" />
    <circle cx="232" cy="134" r="10" fill="#12302f" />
    <circle cx="235.5" cy="130.5" r="3.2" fill="#fff" />
    <path d="M222 118q10-8 20 0" stroke="#c94f28" strokeWidth="4" strokeLinecap="round" fill="none" />
    <circle cx="312" cy="150" r="3.5" fill="#c94f28" />
    <circle cx="298" cy="144" r="3.5" fill="#c94f28" />
    <path d="M284 176q20 10 38-4" stroke="#c94f28" strokeWidth="4" strokeLinecap="round" fill="none" />
    <circle cx="250" cy="164" r="11" fill="#ff8a65" opacity="0.55" />

    <path d="M84 344H372" stroke="#fff" strokeWidth="2.5" strokeDasharray="3 8" strokeLinecap="round" />
    <path d="M338 470h22v62h-22zM374 470h22v62h-22z" fill="#12302f" />
    <path d="M330 526h32v12h-38q0-10 6-12zM372 526h26q6 2 6 12h-32z" fill="#fff" />
    <path d="M330 436q36-24 74 0l8 52q-44 16-90 0z" fill="#c9b8f5" />
    <path d="M372 425q18 0 32 11l8 52q-18 8-40 8z" fill="#a894e6" />
    <path d="M334 440q-22 12-30 42" stroke="#eeb08f" strokeWidth="15" strokeLinecap="round" fill="none" />
    <path d="M402 440q20 14 24 44" stroke="#eeb08f" strokeWidth="15" strokeLinecap="round" fill="none" />
    <circle cx="367" cy="390" r="39" fill="#eeb08f" />
    <path
      d="M327 392C322 352 346 340 370 342C398 344 412 366 407 394C396 386 388 374 384 366C368 380 344 382 327 392Z"
      fill="#12302f"
    />
    <circle cx="353" cy="396" r="3.6" fill="#12302f" />
    <circle cx="381" cy="396" r="3.6" fill="#12302f" />
    <path d="M356 409q11 9 22 0" stroke="#8a3d12" strokeWidth="3.2" strokeLinecap="round" fill="none" />
  </svg>
);
