/** Small pictures for the games, each on a 40 by 40 square. */
const drawn = {
  leaf: (
    <>
      <path d="M6 34C4 14 18 4 36 5C37 24 26 37 6 34z" fill="#2f9e6e" />
      <path d="M6 34Q18 22 29 12M15 26V17M20 21h9" stroke="#d8f3e2" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  flower: (
    <>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cx="20"
          cy="10"
          rx="6.500"
          ry="8.500"
          fill="#a894e6"
          transform={`rotate(${angle} 20 20)`}
        />
      ))}
      <circle cx="20" cy="20" r="6" fill="#ffd24a" />
    </>
  ),
  apple: (
    <>
      <path d="M20 12C12 6 4 12 5 22C6 32 14 38 20 35C26 38 34 32 35 22C36 12 28 6 20 12z" fill="#e0405e" />
      <path d="M20 12Q20 6 24 3" stroke="#8a3d12" strokeWidth="2.500" fill="none" strokeLinecap="round" />
      <path d="M23 8q6-6 11-2q-4 6-11 2z" fill="#2f9e6e" />
    </>
  ),
  chilli: (
    <>
      <path d="M27 9C35 14 30 34 6 36C16 30 16 12 27 9z" fill="#c2182b" />
      <path d="M26 10q2-6 8-7M22 11q5-4 10 1" stroke="#2f7d4f" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  ),
  sun: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <path
          key={angle}
          d="M20 2v6"
          stroke="#f0a400"
          strokeWidth="3.500"
          strokeLinecap="round"
          transform={`rotate(${angle} 20 20)`}
        />
      ))}
      <circle cx="20" cy="20" r="10" fill="#ffc42e" />
    </>
  ),
  fish: (
    <>
      <path d="M4 20Q16 4 28 20Q16 36 4 20z" fill="#2f86d6" />
      <path d="M26 20l11-9v18z" fill="#1c5f9e" />
      <circle cx="11.500" cy="18" r="2" fill="#fff" />
    </>
  ),
  ball: (
    <>
      <circle cx="20" cy="20" r="16" fill="#ff8a65" />
      <path d="M4 20h32M20 4v32M9 9q11 11 0 22M31 9q-11 11 0 22" stroke="#fff" strokeWidth="2" fill="none" />
    </>
  ),
  star: <path d="M20 3l5 11 12 1.500-9 8 2.500 12L20 29.500 9.500 35.500 12 23.500l-9-8L15 14z" fill="#f0a400" />,
};

export type PictureName = keyof typeof drawn;
export const pictureNames = Object.keys(drawn) as PictureName[];
export const Picture = ({ name }: { name: PictureName }) => drawn[name];
