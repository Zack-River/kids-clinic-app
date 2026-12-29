/** A bed seen from above. The blanket has the colour of its state, and a head lies on the pillow when someone is in. */
export const BedDrawing = ({ look }: { look: string }) => (
  <svg className="bed-drawing" viewBox="0 0 80 112" aria-hidden="true">
    <rect className="frame" x="3" y="3" width="74" height="106" rx="11" />
    <rect className="sheet" x="9" y="9" width="62" height="94" rx="7" />
    <rect className="pillow" x="17" y="14" width="46" height="23" rx="8" />
    {look === 'OCCUPIED' && <circle className="head" cx="40" cy="27" r="10.500" />}
    <path className="blanket" d="M9 45q31-9 62 0v51a7 7 0 0 1-7 7H16a7 7 0 0 1-7-7z" />
    <path className="fold" d="M9 45q31-9 62 0v10q-31-9-62 0z" />
  </svg>
);

/** A room, drawn as a small home. */
export const HomeDrawing = () => (
  <svg className="home-drawing" viewBox="0 0 64 60" aria-hidden="true">
    <path className="walls" d="M11 27v26a4 4 0 0 0 4 4h34a4 4 0 0 0 4-4V27L32 9z" />
    <path className="roof" d="M5 30L32 6l27 24" />
    <path className="door" d="M26 57V42a6 6 0 0 1 12 0v15z" />
  </svg>
);
