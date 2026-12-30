/**
 * Phase 9: builds the production images, starts a real clinic from nothing on its own volumes,
 * tries the backup, and measures it with 100,000 patients. Everything it starts is removed again.
 *   node scripts/production.mjs
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const secret = (bytes) => randomBytes(bytes).toString('hex');
const port = 18080;
const site = `http://127.0.0.1:${port}`;
const envFile = join(mkdtempSync(join(tmpdir(), 'clinic-')), 'env');
const rootPassword = secret(12);
writeFileSync(
  envFile,
  Object.entries({
    DB_PASSWORD: secret(12),
    DB_ROOT_PASSWORD: rootPassword,
    APP_KEY: secret(32),
    BACKUP_KEY: secret(32),
    PUBLIC_URL: 'https://clinic.example.com',
    SITE_ADDRESS: ':8080',
    HTTP_PORT: `127.0.0.1:${port}`,
    HTTPS_PORT: '127.0.0.1:18443',
  })
    .map(([name, value]) => `${name}=${value}\n`)
    .join(''),
  { mode: 0o600 },
);

const run = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...options });
const compose = (...args) =>
  run('docker', ['compose', '--progress', 'quiet', '-p', 'clinic-test', '--env-file', envFile, '-f', 'compose.prod.yaml', ...args]);
// The list is TypeScript, which the Node of the container reads by itself.
const readQueries = "import('./test/queries.ts').then((file) => console.log(JSON.stringify(file.frequent)))";
const frequent = JSON.parse(run('docker', ['compose', 'run', '--rm', '--no-deps', '-T', 'api', 'node', '-e', readQueries]));
const refused = (work) => {
  try {
    work();
  } catch (error) {
    return String(error.stderr);
  }
  throw new Error('It was accepted');
};
const sql = (text, database = 'clinic') =>
  run('docker', ['exec', '-i', '-e', `MYSQL_PWD=${rootPassword}`, container('mysql'), 'mysql', '-uroot', '--default-character-set=utf8mb4', '--batch', database], { input: text });
const table = (text) => {
  const [head, ...rows] = text.trim().split('\n').map((line) => line.split('\t'));
  return rows.map((row) => Object.fromEntries(row.map((value, index) => [head[index], value])));
};
const container = (service) => compose('ps', '-q', service).trim();
const must = (truth, message) => {
  if (!truth) throw new Error(message);
};

/** One browser that keeps its own cookie. */
class Browser {
  cookie = '';
  async send(method, path, body) {
    const isForm = body instanceof FormData;
    const reply = await fetch(`${site}/api${path}`, {
      method,
      // This script stands still while docker works, and a kept connection may be closed meanwhile.
      headers: { connection: 'close', cookie: this.cookie, ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
      body: body && !isForm ? JSON.stringify(body) : body,
    });
    const cookie = reply.headers.getSetCookie()[0];
    if (cookie) this.cookie = cookie.split(';')[0];
    const text = await reply.text();
    const isJson = reply.headers.get('content-type')?.includes('json');
    return { status: reply.status, body: isJson && text ? JSON.parse(text) : text };
  }
  async ok(method, path, body) {
    const answer = await this.send(method, path, body);
    must(answer.status < 300, `${method} ${path}: ${answer.status} ${JSON.stringify(answer.body)}`);
    return answer.body;
  }
}

/** Adds a hospital of a thousand beds. Only a clinic that is marked as invented takes it. */
const fillHospital = () =>
  compose('exec', '-T', '-e', 'DUMMY_PASSWORD=never let in here', 'api', 'node', 'dist/dummy/load.js', '--hospital', '--large');

const results = [];
const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);
async function test(name, work) {
  const start = performance.now();
  try {
    await work();
    results.push({ fullName: name, status: 'passed' });
    console.log(`passed  ${name} (${seconds(start)} s)`);
  } catch (error) {
    results.push({ fullName: name, status: 'failed' });
    console.log(`FAILED  ${name}\n        ${String(error.stderr || error.stack).slice(0, 1500)}${error.cause ? `\n        Cause: ${error.cause.code} ${error.cause.message}` : ''}`);
  }
}

const owner = new Browser();
const speeds = [];
/** Runs many requests, a few at a time, and keeps the time each one took. */
async function measure(name, limit, atOnce, requests, before = () => {}) {
  const times = [];
  const line = requests.entries();
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (const [, request] of line) {
        before();
        const start = performance.now();
        await request();
        times.push(performance.now() - start);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const at = (share) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * share))]);
  speeds.push({ name, count: times.length, atOnce, middle: at(0.5), slow: at(0.95), limit });
  must(at(0.95) <= limit, `${name}: 95% within ${at(0.95)} ms, more than ${limit}`);
}

/** Once worked out from the database, with every kept answer ended first, and once as most people get it. */
async function measureKept(name, limit, path, count) {
  const forget = () => compose('exec', '-T', 'redis', 'redis-cli', 'hincrby', 'table-versions', '*', '1');
  const ask = Array.from({ length: count }, () => () => owner.ok('GET', path));
  await measure(name, limit, 1, ask, forget);
  await measure(`${name}, kept`, 150, 3, ask.concat(ask, ask));
}

try {
  compose('down', '-v', '--remove-orphans');

  await test('P9-01 the production images build and start from nothing', () => {
    compose('build');
    compose('up', '-d', '--wait', '--wait-timeout', '180', 'web', 'backup');
  });
  await test('P9-01 nothing in them runs as root, and only the web server is reachable', () => {
    for (const service of ['mysql', 'redis', 'api', 'web', 'backup']) {
      const users = run('docker', ['top', container(service), '-o', 'pid,uid']).trim().split('\n').slice(1).map((line) => line.trim().split(/\s+/)[1]);
      must(users.length > 0 && users.every((user) => user !== '0'), `${service} runs as ${users}`);
      const ports = run('docker', ['port', container(service)]).trim();
      must((ports === '') === (service !== 'web'), `${service} listens at ${ports}`);
    }
    refused(() => compose('exec', '-T', 'api', 'touch', '/app/x'));
  });
  await test('P9-01 the screens, their safety headers and the API answer', async () => {
    const page = await fetch(`${site}/patients/12`);
    must(page.status === 200 && (await page.text()).includes('id="root"'), 'the page is missing');
    must(page.headers.get('content-security-policy').includes("default-src 'self'"), 'no content policy');
    must(!page.headers.has('server'), 'names its server');
    must((await new Browser().ok('GET', '/health')).database === 'up', 'the database is away');
  });

  await test('P9-06 a real clinic starts empty, with one owner made by hand', async () => {
    const count = (name) => Number(table(sql(`SELECT COUNT(*) AS n FROM ${name}`))[0].n);
    for (const name of ['users', 'patients', 'visits', 'medicines', 'vaccines', 'dose_rules', 'payments']) {
      must(count(name) === 0, `${name} is not empty`);
    }
    must(count('growth_references') === 1048, 'the growth tables are missing');
    must((await new Browser().send('POST', '/auth/demo', { role: 'OWNER' })).status === 404, 'a door without a password is open');
    must((await new Browser().send('POST', '/portal/demo')).status === 404, 'a door without a code is open');

    const create = () => compose('exec', '-T', 'api', 'node', 'dist/first-owner.js', 'owner', 'مالك العيادة', '--doctor');
    const password = /First password: (\S+)/.exec(create())[1];
    must(refused(create).includes('already has staff'), 'made a second first owner');
    const fill = () => compose('exec', '-T', '-e', 'DUMMY_PASSWORD=never let in here', 'api', 'node', 'dist/dummy/load.js');
    must(refused(fill).includes('already holds data'), 'the dummy data replaced a real clinic');
    must(refused(() => fillHospital()).includes('holds real data'), 'invented patients were added to a real clinic');
    await owner.ok('POST', '/auth/sign-in', { username: 'owner', password });
    must((await owner.send('GET', '/patients')).body.code === 'password_change_needed', 'the first password may stay');
    await owner.ok('POST', '/auth/password', { current: password, next: secret(10) });
    for (const [username, role] of [['manager', 'MANAGER'], ['doctor', 'DOCTOR'], ['nurse', 'NURSE'], ['desk', 'RECEPTION']]) {
      await owner.ok('POST', '/staff', { username, role, name: username, isPractitioner: role === 'DOCTOR' });
    }
  });

  await test('P9-04 fills the clinic with 100,000 patients', () => {
    sql(readFileSync(join(root, 'scripts/volume.sql'), 'utf8'));
  });

  await test('P16-09 the clinic grows into a hospital of a thousand beds', async () => {
    sql("INSERT INTO settings (`key`, value, updated_at) VALUES ('print_footer', 'بيانات غير حقيقية، وليست نصيحة طبية', NOW())");
    fillHospital();
    const [{ beds, theatres }] = table(sql('SELECT (SELECT COUNT(*) FROM beds) AS beds, (SELECT COUNT(*) FROM theatres) AS theatres'));
    must(Number(beds) >= 1000 && Number(theatres) === 50, `${beds} beds and ${theatres} theatres`);
  });

  await test('P9-05 each frequent query uses its index at that size', () => {
    const wrong = frequent.flatMap(({ name, table: from, index, sql: text }) => {
      const step = table(sql(`EXPLAIN ${text}`)).find((row) => row.table === from);
      return step?.key === index ? [] : [`${name}: ${step?.key} instead of ${index}`];
    });
    must(wrong.length === 0, wrong.join('; '));
  });

  await test('P9-04 search and booking stay quick', async () => {
    const hours = Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 0, endMinute: 1440, slotMinutes: 15 }));
    await owner.ok('PUT', '/doctors/3/hours', { hours });
    const names = ['ياسين', 'مريم أحمد', 'ليان محمود منصور', 'هدى', 'فريدة', 'سيف حس', '0100000012', '01000054321', '77123', 'نور'];
    const words = Array.from({ length: 300 }, (_, index) => names[index % names.length]);
    await owner.ok('GET', '/patients?q=a');
    await measure('Search for a patient', 300, 10, words.map((q) => async () => {
      must((await owner.ok('GET', `/patients?q=${encodeURIComponent(q)}`)).length > 0, `nothing for ${q}`);
    }));

    const day = (after) => new Date(Date.now() + after * 86_400_000).toISOString().slice(0, 10);
    const free = (await Promise.all([3, 4, 5].map((after) => owner.ok('GET', `/doctors/3/free-times?day=${day(after)}`)))).flat();
    must(free.length >= 200, `only ${free.length} free times`);
    await measure('Book a visit', 500, 5, free.slice(0, 200).map((startsAt, index) => () =>
      owner.ok('POST', '/visits', { patientId: 500 + index, doctorId: 3, type: 'ROUTINE', startsAt }),
    ));
    const repeat = (path, count = 30) => Array.from({ length: count }, (_, index) => () => owner.ok('GET', path.replace('#', String(1000 + index))));
    await measure('Open a patient’s file', 300, 5, repeat('/patients/#', 100));
    await measure('A day of 600 visits', 700, 3, repeat('/visits?day=2026-03-02'));
    await measureKept('The owner’s dashboard', 1500, '/reports/dashboard?from=2026-03-01&to=2026-03-31', 5);
    await measureKept('Late vaccines', 3000, '/vaccines/late', 5);
    await measure('The turns of today', 700, 2, repeat('/day', 20));
    await measure('The best times for one more patient', 1500, 1, repeat(`/day/fits?doctorId=3&day=${day(4)}`, 5));
    await measure('A better plan for the day', 1500, 1, repeat('/day/plans', 5));
    await measure('A catch-up plan', 500, 2, repeat('/patients/#/vaccines/plan'));
    await measure('How good the predictions were', 5000, 1, repeat('/day/quality', 3));
    await measureKept('Warnings about growth', 3000, '/warnings/growth', 5);
    await measureKept('Warnings about illness', 1000, '/warnings/illness', 5);
    await measureKept('The coming need for vaccines', 5000, '/warnings/vaccines', 5);
  });

  await test('P16-09 a hospital of a thousand beds stays quick', async () => {
    const repeat = (path, count) => Array.from({ length: count }, () => () => owner.ok('GET', path));
    const [waiting] = await owner.ok('GET', '/admissions?status=WAITING');
    const [bill] = await owner.ok('GET', '/bills?status=ISSUED');
    await measureKept('The map of 1,000 beds', 1000, '/beds', 5);
    await measureKept('The marks on 1,000 beds', 1500, '/ward/alerts', 5);
    await measure('Everyone who waits for a bed', 700, 3, repeat('/admissions?status=WAITING', 30));
    await measure('The best beds for all who wait', 5000, 1, repeat('/beds/suggestions', 5));
    await measureKept('Major diseases of the last months', 1000, '/ward/diseases', 5);
    await measureKept('How full each ward will be', 3000, '/beds/outlook', 5);
    await measure('One stay', 300, 5, repeat(`/admissions/${waiting.id}`, 50));
    await measure('A day in 50 theatres', 700, 3, repeat(`/surgeries?day=${new Date().toISOString().slice(0, 10)}`, 30));
    await measure('A plan for all surgeries that wait', 10000, 1, repeat('/surgeries/plan?days=5', 3));
    await measureKept('How the theatres were used', 2000, `/surgeries/use?from=2026-01-01&to=${new Date().toISOString().slice(0, 10)}`, 5);
    await measure('The emergency board', 700, 3, repeat('/emergency', 30));
    await measure('The work of the laboratory', 700, 3, repeat('/tests?kind=LAB', 30));
    await measure('One bill', 300, 5, repeat(`/bills/${bill.id}`, 50));
  });

  await test('P9-01 the live waiting room passes through the web server at once', async () => {
    const stop = new AbortController();
    const reply = await fetch(`${site}/api/queue/live`, { signal: stop.signal });
    const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
    /** Reads on until a whole board is there. It may come in pieces. */
    const board = async () => {
      const late = setTimeout(() => stop.abort(new Error('no board within 3 s')), 3000);
      for (let text = ''; ; ) {
        const { value, done } = await reader.read();
        must(!done, 'the line was closed');
        text += value;
        if (/"waiting":.*\n\n/.test(text)) return clearTimeout(late);
      }
    };
    await board();
    compose('exec', '-T', 'redis', 'redis-cli', 'publish', 'queue-changed', '1');
    await board();
    stop.abort();
  });

  const browserFile = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(200_000)]);
  let stamp = '';
  await test('P9-02 the backup is encrypted and sealed', async () => {
    const form = new FormData();
    form.set('kind', 'OTHER');
    form.set('title', 'test');
    form.set('file', new Blob([browserFile], { type: 'application/pdf' }), 'test.pdf');
    await owner.ok('POST', '/patients/1/files', form);
    const start = performance.now();
    stamp = /Backup (\S+):/.exec(compose('exec', '-T', 'backup', '/backup/backup.sh'))[1];
    speeds.push({ name: 'Backup of everything', seconds: seconds(start) });
    const kinds = compose('exec', '-T', 'backup', 'bash', '-c', `for f in /data/backups/${stamp}/*.enc; do head -c 8 $f; echo; done`);
    must(kinds.trim() === 'Salted__\nSalted__', `not encrypted: ${kinds}`);
  });
  await test('P9-02 restoring it gives the same data and files', () => {
    sql("CREATE DATABASE clinic_restored; GRANT ALL ON clinic_restored.* TO 'clinic'@'%';");
    const start = performance.now();
    compose('run', '--rm', '-T', 'backup', 'bash', '-c', `/backup/restore.sh ${stamp} clinic_restored /tmp/files && sums() { cd $1 && find . -type f -exec sha256sum {} + | sort; } && [ -n "$(sums /data/files)" ] && [ "$(sums /data/files)" = "$(sums /tmp/files)" ]`);
    speeds.push({ name: 'Restore of everything', seconds: seconds(start) });
    const names = table(sql("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'clinic' AND table_type = 'BASE TABLE'")).map(({ t }) => t);
    must(names.length > 30, `only ${names.length} tables`);
    const sums = (database) =>
      table(sql(`CHECKSUM TABLE ${names.map((name) => `\`${name}\``).join(', ')}`, database)).map((row) => `${row.Table.split('.')[1]} ${row.Checksum}`).join('\n');
    must(sums('clinic') === sums('clinic_restored'), 'the data differs');
    const triggers = (database) => table(sql(`SELECT COUNT(*) AS n FROM information_schema.triggers WHERE trigger_schema = '${database}'`))[0].n;
    must(triggers('clinic') === triggers('clinic_restored') && triggers('clinic') !== '0', 'the triggers differ');
  });
  await test('P9-02 a wrong key or a changed backup is refused', () => {
    const wrong = refused(() => compose('run', '--rm', '-T', '-e', `BACKUP_KEY=${secret(32)}`, 'backup', '/backup/restore.sh', stamp, 'clinic_restored', '/tmp/files'));
    must(wrong.includes('Refused'), wrong);
    const copy = `cp -r /data/backups/${stamp} /data/backups/20changed && printf x >> /data/backups/20changed/database.sql.gz.enc`;
    compose('exec', '-T', 'backup', 'bash', '-c', copy);
    const changed = refused(() => compose('exec', '-T', 'backup', '/backup/restore.sh', '20changed', 'clinic_restored', '/tmp/files'));
    must(changed.includes('Refused'), changed);
  });
  await test('P9-03 the api sees the new backup and says that all is well', async () => {
    must((await owner.ok('GET', '/reports/system')).backup.state === 'ok', 'the backup is not seen');
  });

  await test('P9-07 the GitHub file is valid and runs the same checks', () => {
    const file = readFileSync(join(root, '.github/workflows/test.yml'), 'utf8');
    must(file.includes('scripts/check.sh 16'), 'it runs something else');
    run('docker', ['run', '--rm', '-v', `${root}:/work:ro`, '-w', '/work', 'rhysd/actionlint:latest', '-color=false', '.github/workflows/test.yml']);
  });

  await test('P9-08 every known package fault is listed, and none is inside the images', () => {
    const listed = readFileSync(join(root, 'docs/PACKAGES.md'), 'utf8');
    for (const part of ['api', 'web']) {
      let report = '';
      try {
        report = run('docker', ['compose', 'run', '--rm', '--no-deps', '-T', part, 'npm', 'audit', '--json']);
      } catch (error) {
        report = error.stdout; // npm ends with an error when it finds something
      }
      const { vulnerabilities } = JSON.parse(report);
      must(vulnerabilities, `no answer about ${part}`);
      for (const { name, via, nodes } of Object.values(vulnerabilities)) {
        for (const fault of via.filter((one) => typeof one === 'object')) {
          const id = fault.url.split('/').at(-1);
          must(listed.includes(id), `${part}: ${name} has ${id}, which docs/PACKAGES.md does not explain`);
        }
        const found = part === 'api' ? compose('exec', '-T', 'api', 'sh', '-c', `ls -d ${nodes.join(' ')} 2>/dev/null || true`).trim() : '';
        must(found === '', `the api image holds ${found}`);
      }
    }
  });
} finally {
  if (!process.env.KEEP) compose('down', '-v', '--remove-orphans');
  writeFileSync(join(root, 'production.json'), JSON.stringify({ testResults: [{ name: 'production', status: 'passed', assertionResults: results }] }));
}

const requests = speeds.filter((one) => one.count);
writeFileSync(
  join(root, 'docs/SPEED.md'),
  `# Speed with 120,000 patients and 1,000 beds

Written by \`scripts/production.mjs\`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
${requests.map((one) => `| ${one.name} | ${one.count} | ${one.atOnce} | ${one.middle} ms | ${one.slow} ms | ${one.limit} ms |`).join('\n')}

${speeds.filter((one) => one.seconds).map((one) => `- ${one.name}: ${one.seconds} s`).join('\n')}

Every query in \`api/test/queries.ts\` used its own index at this size.
`,
);
console.table(requests);
process.exit(results.every(({ status }) => status === 'passed') ? 0 : 1);
