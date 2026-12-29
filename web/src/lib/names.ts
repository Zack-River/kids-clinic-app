export const doctorName = ({ title, name }: { title: string | null; name: string }): string =>
  [title, name].filter(Boolean).join(' ');
