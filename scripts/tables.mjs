/** Writes docs/TABLES.md from the schema file, so the drawings always match the real database. */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const areas = {
  'Staff, settings and the change log': ['User', 'DoctorHour', 'DoctorAbsence', 'Setting', 'AuditLog'],
  Families: ['Guardian', 'Patient', 'PatientGuardian', 'Consent', 'Attachment'],
  'Visits and money': ['Visit', 'QueueDay', 'Measurement', 'Payment', 'LedgerEntry'],
  'Medical notes': ['Consultation', 'ConsultationAddendum', 'Diagnosis', 'Allergy'],
  'Medicines and prescriptions': [
    'DrugFamily', 'Ingredient', 'Medicine', 'MedicineIngredient', 'DoseRule', 'MedicinePair',
    'Prescription', 'PrescriptionItem', 'PrescriptionTemplate', 'PrescriptionTemplateItem',
  ],
  'Vaccines and growth': ['Vaccine', 'VaccineSchedule', 'VaccineBatch', 'Vaccination', 'StockMove', 'GrowthReference'],
  Reminders: ['Message'],
  'The entrance': ['Gate', 'GateCall'],
  'What each place sets up itself': [
    'Department', 'Service', 'Position', 'PositionPermission', 'CustomField', 'CustomOption', 'CustomAnswer',
  ],
  'Beds and the ward': ['Room', 'Bed', 'Admission', 'BedStay', 'VitalSign', 'WardNote', 'WardMedicine', 'WardDose', 'Disease', 'DiseaseCase'],
  Surgery: [
    'Theatre', 'Equipment', 'Procedure', 'ProcedureEquipment', 'Surgery', 'SurgeryMember', 'SafetyCheck',
  ],
  'Emergency and tests': ['EmergencyCase', 'TestType', 'TestOrder'],
  'Bills and insurance': ['Insurer', 'Policy', 'Bill', 'BillLine'],
};

const source = readFileSync('api/prisma/schema.prisma', 'utf8');
const models = Object.fromEntries(
  [...source.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, name, body]) => {
    const lines = body.split('\n').map((line) => line.trim());
    const fields = lines.filter((line) => /^\w+\s+\w+/.test(line)).map((line) => {
      const [, field, type, optional] = /^(\w+)\s+(\w+(?:\[\])?)(\?)?/.exec(line);
      return { field, type, optional: !!optional, line, column: /@map\("(\w+)"\)/.exec(line)?.[1] ?? field };
    });
    const list = (text) => text.split(',').map((one) => one.trim());
    const keys = [
      ...lines.flatMap((line) => (/^@@(?:id|unique)\(\[(.*?)\]/.exec(line) ? [list(/\[(.*?)\]/.exec(line)[1])] : [])),
      ...fields.filter(({ line }) => /@id|@unique/.test(line)).map(({ field }) => [field]),
    ];
    const links = fields.flatMap(({ line, type, field }) => {
      const from = /fields: \[(.*?)\]/.exec(line);
      return from ? [{ to: type, from: list(from[1]), name: field }] : [];
    });
    return [name, { fields, keys, links, table: /@@map\("(\w+)"\)/.exec(body)[1] }];
  }),
);

const drawn = Object.values(areas).flat();
const missing = Object.keys(models).filter((name) => !drawn.includes(name));
if (missing.length) throw new Error(`Add to an area in scripts/tables.mjs: ${missing}`);

const draw = (names) => {
  const out = ['```mermaid', 'erDiagram'];
  for (const name of names) {
    const { fields, keys, links, table } = models[name];
    const shown = links.filter(({ to }) => to !== 'User' || names.includes('User') || name === 'Visit' || name === 'Prescription');
    for (const { to, from, name: role } of shown) {
      const optional = from.some((field) => fields.find((one) => one.field === field).optional);
      const single = keys.some((key) => key.every((field) => from.includes(field)));
      out.push(`  ${models[to].table} ${optional ? '|o' : '||'}--${single ? 'o|' : 'o{'} ${table} : ${role}`);
    }
    out.push(`  ${table} {`);
    for (const { field, type, column, line } of fields) {
      if (models[type.replace('[]', '')]) continue;
      const isId = /@id/.test(line) || (keys[0]?.includes(field) && !fields.some((one) => /@id/.test(one.line)));
      const marks = [isId && 'PK', links.some(({ from }) => from.includes(field)) && 'FK', /@unique/.test(line) && 'UK'];
      out.push(`    ${type.toLowerCase()} ${column} ${marks.filter(Boolean).join(', ')}`.trimEnd());
    }
    out.push('  }');
  }
  return [...out, '```'].join('\n');
};

/** Every table and link without columns, each area in its own colour. */
const colours = ['#d9eeea', '#ffe4da', '#ebe4ff', '#d8f3e2', '#ffe9dc', '#dbe9f8', '#f8dfeb', '#fff3c4', '#dfefdd', '#ffd6e2', '#d3e8ff', '#e8e1f9', '#e0e7ee'];
const overview = () => {
  const out = ['```mermaid', 'erDiagram', '  direction LR'];
  Object.values(areas).forEach((names, area) => {
    out.push(`  classDef area${area} fill:${colours[area]},stroke:#0d5c57,color:#12302f`);
    for (const name of names) out.push(`  ${models[name].table}:::area${area}`);
  });
  for (const [name, { fields, keys, links, table }] of Object.entries(models)) {
    for (const { to, from, name: role } of links) {
      if (to === 'User' && !['Visit', 'Prescription', 'DoctorHour', 'DoctorAbsence', 'SurgeryMember'].includes(name)) continue;
      const optional = from.some((field) => fields.find((one) => one.field === field).optional);
      const single = keys.some((key) => key.every((field) => from.includes(field)));
      out.push(`  ${models[to].table} ${optional ? '|o' : '||'}--${single ? 'o|' : 'o{'} ${table} : ${role}`);
    }
  }
  return [...out, '```'].join('\n');
};

/** A poster with every table and column. A link names its table, in the colour of that table's area. */
const poster = () => {
  const colourOf = Object.fromEntries(Object.values(areas).flatMap((names, area) => names.map((name) => [name, colours[area]])));
  const safe = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const [wide, line, gap, across] = [290, 19, 16, 3];
  const groups = Object.entries(areas).map(([title, names], area) => {
    const cards = names.map((name) => {
      const { fields, keys, links, table } = models[name];
      const rows = fields.filter(({ type }) => !models[type.replace('[]', '')]);
      const key = keys.find((one) => one.length === 1 && rows.some(({ field, line: text }) => field === one[0] && /@id/.test(text))) ?? keys[0] ?? [];
      return { table, height: 34 + rows.length * line + 10, rows: rows.map(({ field, column, type, optional }) => {
        // A link of two columns repeats the patient to keep both rows of the same person. The other column names it.
        const own = { patientId: 'Patient', guardianId: 'Guardian' }[field];
        const link =
          links.find(({ from }) => from.length === 1 && from[0] === field) ??
          (own && own !== name ? { to: own } : links.find(({ from }) => from[0] === field && field !== 'id'));
        return { column, isKey: key.includes(field), type: type.toLowerCase() + (optional ? '?' : ''), to: link && models[link.to].table, colour: link && colourOf[link.to] };
      }) };
    });
    // The tallest first, each into the shortest column.
    const columns = Array.from({ length: Math.min(across, cards.length) }, () => 0);
    for (const card of cards.toSorted((one, two) => two.height - one.height)) {
      const at = columns.indexOf(Math.min(...columns));
      Object.assign(card, { x: gap + at * (wide + gap), y: 52 + columns[at] });
      columns[at] += card.height + gap;
    }
    return { title, colour: colours[area], cards, width: gap + columns.length * (wide + gap), height: 52 + Math.max(...columns) };
  });
  const shelf = 4 * (across * (wide + gap) + gap) + 5 * gap;
  // Groups stand in columns as wide as the widest group, side by side when they are narrow.
  const stacks = Array.from({ length: 4 }, () => 90);
  const full = across * (wide + gap) + gap;
  for (const group of groups.toSorted((one, two) => two.height - one.height)) {
    const at = stacks.indexOf(Math.min(...stacks));
    Object.assign(group, { x: gap + at * (full + gap), y: stacks[at], width: full });
    stacks[at] += group.height + gap;
  }
  const height = Math.max(...stacks) + gap;
  const draw = ({ title, colour, cards, x, y, width, height: tall }) => `<g transform="translate(${x} ${y})"><rect width="${width}" height="${tall}" rx="14" fill="${colour}"/><text x="${gap}" y="35" class="area">${safe(title)}</text>${cards.map((card) => `<g transform="translate(${card.x} ${card.y})"><rect width="${wide}" height="${card.height}" rx="8" fill="#fff" stroke="#0d5c57"/><text x="12" y="23" class="table">${card.table}</text>${card.rows.map((row, index) => { const at = 47 + index * line; return `<text x="12" y="${at}"${row.isKey ? ' class="key"' : ''}>${row.column}</text>${row.to ? `<rect x="${wide - 14 - row.to.length * 7.3}" y="${at - 13}" width="${row.to.length * 7.3 + 6}" height="17" rx="5" fill="${row.colour}"/><text x="${wide - 11}" y="${at}" class="to">${row.to}</text>` : `<text x="${wide - 12}" y="${at}" class="type">${row.type}</text>`}`; }).join('')}</g>`).join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${shelf} ${height}" font-family="Arial, sans-serif" font-size="13" fill="#12302f"><style>.area{font-size:22px;font-weight:700}.table{font-size:16px;font-weight:700}.key{font-weight:700;text-decoration:underline}.type{text-anchor:end;fill:#5b706e}.to{text-anchor:end}</style><rect width="100%" height="100%" fill="#fff"/><text x="${gap}" y="52" font-size="36" font-weight="700">The database: ${Object.keys(models).length} tables</text><text x="${gap + 560}" y="50" font-size="18">Underlined is the key. A coloured name is a link to that table, in the colour of its part. A question mark may be empty.</text>${groups.map(draw).join('')}</svg>\n`;
};
writeFileSync('docs/database.svg', poster());

const readQueries = "import('./test/queries.ts').then((file) => console.log(JSON.stringify(file.frequent)))";
const queries = JSON.parse(
  execFileSync('docker', ['compose', 'run', '--rm', '--no-deps', '-T', 'api', 'node', '-e', readQueries], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
);

writeFileSync(
  'docs/TABLES.md',
  `# Tables

Written by \`scripts/tables.mjs\` from the schema file. Do not edit. The reasons are in [DATABASE.md](DATABASE.md).

${Object.keys(models).length} tables. PK is the key, FK a link, UK a value that cannot repeat.
Most tables also name the staff member who wrote the row. Those links are drawn only where they matter.

## All tables on one page

Each colour is one part of the app. [A poster with every column](database.svg) is easier to zoom into, and each part is drawn below.

${overview()}

${Object.entries(areas).map(([title, names]) => `## ${title}\n\n${draw(names)}`).join('\n\n')}

## Frequent queries and their indexes

Tested on every run in P0-09, and with 100,000 patients in P9-05.

| Query | Index |
| --- | --- |
${queries.map(({ name, index }) => `| ${name[0].toUpperCase()}${name.slice(1)} | \`${index}\` |`).join('\n')}
`,
);
