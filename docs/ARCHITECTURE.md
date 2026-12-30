# Structure

One server program, one set of screens, one database. The same program serves one doctor's clinic and a hospital of a
thousand beds: the owner switches parts on, and nothing is split further. [SPEED.md](SPEED.md) shows that this is enough.
The tables are described in [DATABASE.md](DATABASE.md).

## The whole system

```mermaid
flowchart LR
  staff([Staff]) --> web
  parent([Parents]) --> web
  screen([Waiting-room screen]) --> web
  pharmacist([Pharmacist scanning a prescription]) --> web
  subgraph server [One server, Docker Compose]
    web[Caddy<br/>HTTPS and the React screens] -->|/api| api[NestJS on Fastify]
    api --> mysql[(MySQL)]
    api --> redis[(Redis<br/>sessions, limits, jobs, kept answers)]
    api --> files[(Private files)]
    backup[Backup<br/>once a day, encrypted] --> mysql
    backup --> files
    backup --> copies[(Backups)]
    api -. reads the dates .-> copies
  end
  api -. later .-> sms[SMS or WhatsApp company]
  api -. optional .-> alert[Alert address]
```

Only the web server is reachable from outside. Every container runs without root.

## Folders

| Folder | What it holds |
| --- | --- |
| `api/src/<module>` | One folder for each part of the clinic: controller, input rules, services |
| `api/src/common` | Clock, Arabic text, errors, secrets, input helpers |
| `api/prisma` | The schema and its migrations |
| `api/test` | One file for each phase, plus the database rules and the integration story |
| `web/src/lib` | API calls, languages, session |
| `web/src/ui` | Forms, tables, dialogs and charts that every page shares |
| `web/src/pages`, `portal`, `print` | Staff screens, parent screens, papers |
| `web/e2e` | Browser tests |
| `docker`, `compose*.yaml` | Images and the three setups: development, browser tests, production |
| `scripts` | The checks of each phase |

## Parts of the API

```mermaid
flowchart TD
  portal[portal] --> visits
  portal --> families
  portal --> vaccines
  jobs[jobs] --> messages
  jobs --> system[system: backup watch]
  messages --> vaccines
  reports --> money
  prescriptions --> catalogue
  consultations --> visits
  prescriptions --> consultations
  money --> visits
  vaccines --> families
  growth --> families
  day[day: predictions and plans] --> visits
  portal --> day
  gate[gate: check-in and live turn] --> visits
  gate --> day
  gate --> families
  warnings --> growth
  warnings --> consultations
  warnings --> vaccines
  emergency[emergency] --> beds
  surgery[surgery and its planner] --> beds
  ward[ward: signs, notes, doses] --> beds[beds and stays]
  beds --> families
  orders[orders: laboratory, imaging] --> families
  bills[bills and insurers] --> beds
  bills --> surgery
  bills --> orders
  visits --> families[families, consent, files, allergies]
  visits --> staff[staff and their hours]
  subgraph everywhere [Used by all]
    auth[auth and permissions]
    audit[change log]
    database[(database, Redis)]
    settings[settings, setup: parts, departments,<br/>positions, own questions]
  end
```

An entrance screen is a device that a manager has opened. It holds its own secret cookie and no staff session, so it can only
find a family by phone and date of birth, check a child in and call reception. Its code for phones is signed and changes every five minutes.
The address that follows a turn is signed too, and works only on that day.

The arrows show which part needs the data of which. Each request takes the same way:

```mermaid
flowchart LR
  request --> guard{Guard: who is this,<br/>and may they?}
  guard -->|no| refused[401 or 403]
  guard -->|yes| input{Input rules}
  input -->|wrong| fields[422 with each wrong field]
  input -->|right| service[Service: one transaction]
  service --> log[Change log, in the same transaction]
  log --> answer
```

- An endpoint that does not say who may use it stops the server from starting.
- Errors always look the same: `{ code, fields?, details? }`. The screens turn codes into words, in both languages.

## Answers kept in Redis

Slow answers, and those that every screen asks for again, are worked out once and kept: the bed map and its marks, how full the wards
will be, the dashboard, the use of theatres, major diseases, late vaccines, the need for vaccines and the early warnings.

```mermaid
flowchart LR
  ask[Someone asks] --> same{Kept, and no table<br/>changed since?}
  same -->|yes| give[Give it]
  same -->|no| work[Work it out in MySQL] --> keep[Keep it, encrypted] --> give
  save[A change is saved] --> number[Its table gets a new number] -.-> same
```

- **A change shows at once.** The connection itself notices which tables a transaction changed, so no service can forget to say so. A transaction that is taken back changes nothing.
- **Each answer names its tables** in [`kept.ts`](../api/src/database/kept.ts). A test runs every one on a full hospital and fails when a table is missing.
- **Many who ask at once cause one piece of work.**
- **Permissions are checked before every answer,** kept or not. What Redis holds is encrypted, as it has names in it.
- **Redis may be away.** Then each answer is worked out again.
- What ages by the clock has a limit: 20 seconds for the marks on beds, a minute for the dashboard, 10 minutes for the rest.
- A change made straight in the database, outside the app, is seen after that limit or a restart.

## One program, any place

```mermaid
flowchart LR
  owner([Owner]) --> kind[Kind of place:<br/>one of 12, from a dentist<br/>to a hospital]
  kind --> parts[Parts on or off]
  kind --> lists[Departments, services,<br/>positions, own questions]
  parts --> guard{Guard}
  request[Any request] --> guard
  guard -->|part is off| closed[403]
  guard -->|part is on| rights{Role, and the<br/>position's permissions}
```

- **A part that is off is really off.** The API refuses it, and its pages, reminders and warnings disappear. It cannot be switched off while it still has open work, such as a patient in a bed.
- **A position adds permissions to a role, and never medical or owner rights.** It counts from the next request.
- **The place's own questions** have a type and rules, may belong to one department, and may be medical. Reception never receives a medical one.

## A stay, a surgery and a bill

```mermaid
stateDiagram-v2
  [*] --> WAITING: a doctor asks for a bed
  WAITING --> ADMITTED: lies in a bed
  WAITING --> CANCELLED
  ADMITTED --> DISCHARGED: the bed waits for cleaning
  DISCHARGED --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> REQUESTED
  REQUESTED --> SCHEDULED: theatre, team and machines are free
  SCHEDULED --> REQUESTED: loses its time
  SCHEDULED --> IN_THEATRE: the first part of the checklist is done
  IN_THEATRE --> RECOVERY: the other two parts are done
  RECOVERY --> COMPLETED: with a report
  REQUESTED --> CANCELLED
  SCHEDULED --> CANCELLED
  COMPLETED --> [*]
```

```mermaid
flowchart LR
  emergency[Emergency:<br/>name may be unknown] --> level[Level, advised by the signs]
  level --> doctor[Doctor, tests]
  doctor -->|goes home| bill
  doctor -->|needs a bed| stay[Stay]
  stay --> surgery[Surgery]
  surgery --> stay
  stay --> bill[Bill: nights, surgeries, tests]
  bill --> insurer[Insurer's part]
  bill --> patient[Patient's part, in pieces]
```

A plan for many beds or surgeries is saved whole or not at all, and each place is checked again while it is locked.
So a plan that somebody else has overtaken is refused, and never half saved.

## Signing in

```mermaid
sequenceDiagram
  actor Person
  participant API
  participant Redis
  participant MySQL
  Person->>API: name and password
  API->>Redis: count this try
  alt more than 5 for the name, or 100 for the address, in 15 minutes
    API-->>Person: 429 locked
  end
  API->>MySQL: find the person
  API->>API: check the password (same time for an unknown name)
  opt two-step sign-in is on
    API->>Redis: keep a ticket for 5 minutes
    API-->>Person: ask for the code
    Person->>API: ticket and code
  end
  API->>Redis: keep the session under a hash of the cookie
  API-->>Person: cookie that scripts cannot read
  Note over API,MySQL: Every later request reads the person again,<br/>so a closed account or a new role counts at once
```

A session ends after 30 minutes without use, after 12 hours in any case, and when the password changes.
An owner or manager can also end every session of a member of staff at once.

## A visit

```mermaid
stateDiagram-v2
  [*] --> REQUESTED: a parent asks
  [*] --> SCHEDULED: reception books
  REQUESTED --> SCHEDULED: accepted
  REQUESTED --> CANCELLED
  SCHEDULED --> CHECKED_IN: arrived, gets a number
  SCHEDULED --> CANCELLED
  SCHEDULED --> NO_SHOW
  NO_SHOW --> CHECKED_IN: came late
  CHECKED_IN --> WITH_DOCTOR: called
  CHECKED_IN --> CANCELLED: left
  WITH_DOCTOR --> CHECKED_IN: sent back to wait
  WITH_DOCTOR --> COMPLETED
  COMPLETED --> [*]
  CANCELLED --> [*]
```

The same list is in `api/src/visits/steps.ts`, and any other step is refused.

### Two people book the same time

```mermaid
sequenceDiagram
  participant A as Reception 1
  participant API
  participant DB as MySQL
  participant B as Reception 2
  A->>API: 10:00 with doctor 3
  B->>API: 10:00 with doctor 3
  API->>DB: A locks the doctor, then the child
  Note over API,DB: B waits for the lock
  API->>DB: is 10:00 free? yes, save
  API-->>A: booked
  API->>DB: B gets the lock: is 10:00 free? no
  API-->>B: 409, the time is taken
```

### The waiting-room screen

```mermaid
flowchart LR
  desk[A visit changes] --> save[(MySQL)]
  save --> publish[Redis message: changed]
  publish --> read[One read of today's numbers]
  read --> screens[Every open screen, over one open line]
```

It shows numbers and doctors, never a child's name. The page with the games (`/play`) listens to the same line, so a phone
knows when its number is called. The number stays on the phone and is never sent.

## Writing a prescription

```mermaid
flowchart TD
  start[The doctor adds medicines] --> reviewed{Allergies reviewed?}
  reviewed -->|no| stop1[Refused]
  reviewed -->|yes| allergy{Same ingredient or drug family<br/>as an allergy?}
  allergy -->|yes| stop2[Refused, no way around]
  allergy -->|no| pair{Goes with the other medicines,<br/>also those already taken?}
  pair -->|never| earlier{Is the other one<br/>an earlier prescription?}
  earlier -->|no| stop4[Refused]
  earlier -->|yes| reason
  pair -->|with care| reason
  pair -->|yes| rule{Approved dose rule?}
  rule -->|none| note[Note: could not be checked]
  rule -->|yes| dose{Dose fits weight, age<br/>and daily limit?}
  dose -->|yes| save[Saved with a code to scan]
  dose -->|no| reason{Written reason?}
  reason -->|no| stop3[Refused]
  reason -->|yes| logged[Reason goes to the change log] --> save
  note --> save
```

The same ingredient in two medicines is added up, also when the other one is an earlier prescription or a ward order. A weight older than 30 days is not used.

## Reminders

```mermaid
flowchart LR
  every15[Every 15 minutes] --> prepare[Write reminders for tomorrow's visits<br/>and vaccines due in 3 days]
  prepare --> consent{Consent?}
  consent -->|no| nothing[Nothing is written]
  consent -->|yes| waiting[(Message: waiting)]
  minute[Every minute] --> due[Messages whose time has come]
  waiting --> due
  due --> again{Still wanted?}
  again -->|no| cancelled[Cancelled]
  again -->|yes| send[Send, up to 3 tries]
  send -->|works| sent[Sent]
  send -->|fails 3 times| failed[Failed: reception calls the family]
```

No company is connected yet. Until then reception sees the list and tells families by phone.

## Screens

```mermaid
flowchart TD
  signin[Sign in] --> home{Role}
  home -->|owner, manager| dashboard[Dashboard]
  home -->|others| today[Today's visits]
  today --> booking[Book] 
  today --> visit[Visit: measure, note,<br/>prescribe, pay]
  visit --> papers[Prescription and receipt]
  children[Children] --> child[Child's file]
  child --> tabs[Health, visits, history,<br/>vaccines, growth, files]
  tabs --> card[Vaccine card]
  dashboard --> results[Doctors, unpaid visits, team]
  dashboard --> money[Money, staff, settings,<br/>change log, messages]
  today --> vaccines[Vaccines and stock]
  today --> medicines[Medicines, dose rules and pairs]
  psignin[Parent sign in] --> phome[My children] --> pchild[Visits, vaccines,<br/>ask for a time]
  queue[Waiting-room screen] -->|code to scan| play[Games and turn alert]
  phome --> play
  verify[Check a prescription by its code]
```

Each role sees only the pages it may use, and the API checks the same permission again.
Arabic runs from right to left and is the first language. English is one click away.

On a phone each table row becomes a small card, and the menu folds into one button.

## Checks

```mermaid
flowchart LR
  code[A change] --> static[Types, lint, format]
  static --> api[API and database tests]
  api --> screens[Browser tests, every page<br/>at 12 screen sizes]
  screens --> production[Production images: start, backup,<br/>restore, 100,000 patients,<br/>1,000 beds]
  production --> result[TESTS.md]
```

`sh scripts/check.sh 16` runs all of it, here and on GitHub.
