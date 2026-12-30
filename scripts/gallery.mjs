// Writes docs/SCREENS.md from the list of pictures. scripts/pictures.sh runs it in the web container, whose Node reads TypeScript.
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { clinic, hospital } from '../web/e2e/gallery/pages.ts';

const names = { VISITOR: 'Anyone', PARENT: 'Family', GATE: 'Entrance' };
const seenBy = (who) => names[who] ?? who[0] + who.slice(1).toLowerCase();
const all = [...clinic, ...hospital];
const files = all.flatMap(([, pictures]) => pictures.map(({ file }) => file));
const missing = files.filter((file) => !existsSync(`docs/pages/${file}.webp`));
const extra = readdirSync('docs/pages').filter((name) => !files.includes(name.replace('.webp', '')));
if (missing.length || extra.length) throw new Error(`Missing: ${missing.join(', ') || 'none'}. Not in the list: ${extra.join(', ') || 'none'}`);

const anchor = (title) => title.toLowerCase().replace(/[^\w\s-]/g, '').replaceAll(' ', '-');
const cell = ({ file, text, who }, wide) =>
  `<td width="${wide}%" valign="top"><a href="pages/${file}.webp"><img src="pages/${file}.webp" alt="${text}"></a><br>${text}<br><sub>${seenBy(who)}</sub></td>`;
const table = (pictures, across) => {
  const rows = [];
  for (let at = 0; at < pictures.length; at += across) {
    rows.push(`<tr>\n${pictures.slice(at, at + across).map((one) => cell(one, Math.floor(100 / across))).join('\n')}\n</tr>`);
  }
  return `<table>\n${rows.join('\n')}\n</table>`;
};
const section = ([title, pictures]) => {
  const [phone, wide] = [pictures.filter((one) => one.phone), pictures.filter((one) => !one.phone)];
  return [`## ${title}`, '', ...(wide.length ? [table(wide, 2), ''] : []), ...(phone.length ? [table(phone, 3), ''] : [])].join('\n');
};
writeFileSync(
  'docs/SCREENS.md',
  `# Every screen

<!-- Written by scripts/gallery.mjs from web/e2e/gallery/pages.ts. Do not edit by hand. -->

${files.length} pictures of the running system. Every name, number and illness in them is invented. Press a picture to see it whole. The line under it says who has the page open.

${all.map(([title, pictures]) => `- [${title}](#${anchor(title)}) (${pictures.length})`).join('\n')}

# A clinic

${clinic.map(section).join('\n')}
# A hospital

${hospital.map(section).join('\n').trimEnd()}
`,
);
console.log(`docs/SCREENS.md: ${files.length} pictures`);
