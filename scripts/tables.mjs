/** Writes docs/TABLES.md from the schema file, so the drawings always match the real database. */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const areas = {
  'Staff, settings and the change log': ['User', 'DoctorHour', 'DoctorAbsence', 'Setting', 'AuditLog'],
  Families: ['Guardian', 'Patient', 'PatientGuardian', 'Consent', 'Attachment'],
  'Visits and money': ['Visit', 'QueueDay', 'Measurement', 'Payment', 'LedgerEntry'],
  'Medical notes': ['Consultation', 'ConsultationAddendum', 'Diagnosis', 'Allergy'],
  'Medicines and prescriptions': [
    'DrugFamily', 'Ingredient', 'Medicine', 'MedicineIngredient', 'DoseRule',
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

${Object.entries(areas).map(([title, names]) => `## ${title}\n\n${draw(names)}`).join('\n\n')}

## Frequent queries and their indexes

Tested on every run in P0-09, and with 100,000 patients in P9-05.

| Query | Index |
| --- | --- |
${queries.map(({ name, index }) => `| ${name[0].toUpperCase()}${name.slice(1)} | \`${index}\` |`).join('\n')}
`,
);
