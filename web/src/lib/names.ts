export const doctorName = ({ title, name }: { title: string | null; name: string }): string =>
  [title, name].filter(Boolean).join(' ');

/** The week starts on Saturday in Egypt. */
export const week = [6, 0, 1, 2, 3, 4, 5];
