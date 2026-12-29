/** Drawn on a 24 by 24 grid, with lines in the colour of the text beside them. */
const paths = {
  dashboard: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
  today: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4',
  patients: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M10.5 7.500q1.5 1.2 3 0',
  vaccines: 'M14 4l6 6M17 7l-9.5 9.5-3-3L14 4zM11 7l3 3M8 10l3 3M6 15l-3 3M3 21l3-3',
  warnings: 'M12 4l9 16H3zM12 10v4.500M12 17v.500',
  medicines: 'M4.5 13.500l9-9a4.2 4.2 0 0 1 6 6l-9 9a4.2 4.2 0 0 1-6-6zM9 9l6 6',
  money: 'M4 7h16v11H4zM4 7l11-3v3M16 12.500h4',
  messages: 'M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5',
  staff:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M16 4.300a3.5 3.5 0 0 1 0 6.400M18 14.500a5 5 0 0 1 3 4.500v1',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  close: 'M6 6l12 12M18 6L6 18',
  log: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
} as const;

export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);
