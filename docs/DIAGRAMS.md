# The system in drawings

Every drawing of the project, from the outside in. The ones about the database are written from the schema by a script,
so they always match it.

| Question | Drawing |
| --- | --- |
| Who uses it, and for what? | [People and what they do](#people-and-what-they-do) |
| What runs where? | [What runs on the server](#what-runs-on-the-server), [the whole system](ARCHITECTURE.md#the-whole-system) |
| How is the program built inside? | [Layers of one request](#layers-of-one-request), [parts of the API](ARCHITECTURE.md#parts-of-the-api) |
| Where does data come from, and where does it go? | [Data flow](#data-flow) |
| What does the database look like? | [All tables on one page](TABLES.md#all-tables-on-one-page), [each part with its columns](TABLES.md) |
| How does a patient move through it? | [A visit](#a-visit-from-booking-to-payment), [a hospital stay](#a-hospital-stay) |
| How do the important steps work? | [Placing someone in a bed](#placing-someone-in-a-bed), [checking in](#checking-in-at-the-entrance), [suggesting an illness](#suggesting-an-illness), [signing in](ARCHITECTURE.md#signing-in), [two people book the same time](ARCHITECTURE.md#two-people-book-the-same-time), [a prescription](ARCHITECTURE.md#writing-a-prescription) |
| In which states can things be? | [Visit](ARCHITECTURE.md#a-visit), [stay and surgery](ARCHITECTURE.md#a-stay-a-surgery-and-a-bill), [bed](#the-states-of-a-bed) |
| Who may see what? | [What each role sees](#what-each-role-sees) |

## People and what they do

```mermaid
flowchart LR
  owner([Owner]) --- o1[Shapes the place: parts, prices,<br/>positions, questions, colours]
  owner --- o2[Reads results, money and the change log]
  manager([Manager]) --- m1[Staff, prices, reports]
  desk([Reception]) --- d1[Books, checks in, takes payments]
  desk --- d2[Registers families and emergencies]
  nurse([Nurse]) --- n1[Measures, gives vaccines]
  nurse --- n2[Signs and medicines on the ward,<br/>moves patients between beds]
  doctor([Doctor]) --- c1[Notes, prescriptions, tests]
  doctor --- c2[Surgeries, emergencies, discharges]
  family([Family]) --- f1[Asks for a visit, follows the turn]
  family --- f2[Checks in at the entrance screen]
  pharmacist([Pharmacist]) --- p1[Checks a printed prescription by its code]
```

## What runs on the server

```mermaid
flowchart TB
  people([Browsers and phones]) -->|HTTPS, the only open door| web
  subgraph compose [One server, Docker Compose, nothing runs as root]
    web[web<br/>Caddy and the built React screens]
    api[api<br/>NestJS on Fastify<br/>requests and timed jobs]
    migrate[migrate<br/>brings the tables up to date, then ends]
    backup[backup<br/>every day, encrypted]
    mysql[(mysql<br/>MySQL 8.4)]
    redis[(redis<br/>Redis 8)]
    files[(files)]
    backups[(backups)]
  end
  web -->|/api| api
  migrate --> mysql
  api --> mysql
  api --> redis
  api --> files
  backup --> mysql
  backup --> files
  backup --> backups
  api -.->|only reads their dates| backups
```

## Layers of one request

```mermaid
flowchart TB
  screen[React screen<br/>words in Arabic and English, shared parts] -->|JSON over HTTPS| guard
  subgraph api [API]
    guard[Guard<br/>session, role, position, part switched on] --> rules[Input rules<br/>each wrong field is named]
    rules --> service[Service<br/>the rules of the clinic]
    service --> pure[Methods without a database<br/>turns, plans, doses, risks]
    service --> tx[One transaction<br/>locks first, then checks again]
    service --> kept[Kept answers]
    tx --> log[Change log, in the same transaction]
  end
  tx --> mysql[(MySQL<br/>links, checks and triggers<br/>refuse what is impossible)]
  log --> mysql
  kept --> redis[(Redis, encrypted)]
  mysql -.->|which tables changed| kept
```

## Data flow

### From outside

```mermaid
flowchart LR
  family([Family]) -->|phone, date of birth, wishes| system((Kids Clinic))
  system -->|turn, times, vaccine card| family
  staff([Staff]) -->|measurements, notes, payments| system
  system -->|lists, warnings, suggestions| staff
  owner([Owner]) -->|settings, prices, permissions| system
  system -->|results and the change log| owner
  system -->|valid or not, without the patient's file| pharmacist([Pharmacist])
  system -->|numbers only, no names| wall([Waiting-room screen])
```

### Inside

Round is work, a cylinder is a place where data stays.

```mermaid
flowchart TB
  family([Family]) --> p1((Register<br/>and book))
  desk([Reception]) --> p1
  p1 --> d1[(Families<br/>patients, guardians, consents)]
  p1 --> d2[(Visits<br/>visits, queue)]
  d2 --> p2((Predict<br/>turns))
  p2 -->|expected times| family
  d2 --> p3((Examine))
  nurse([Nurse]) -->|measurements| p3
  doctor([Doctor]) -->|note, diagnosis| p3
  p3 --> d3[(Medical notes<br/>measurements, consultations, diagnoses)]
  d3 --> p4((Check and<br/>prescribe))
  d4[(Medicines<br/>dose rules, pairs, ingredients)] --> p4
  d1 -->|allergies| p4
  p4 --> d5[(Prescriptions)]
  p3 --> p5((Look after<br/>in a bed))
  p5 --> d6[(Hospital<br/>beds, stays, signs, surgeries, tests, cases)]
  d6 --> p6((Warn and<br/>plan))
  d3 --> p6
  d7[(Vaccines<br/>batches, stock moves)] --> p6
  p6 -->|marks, warnings, plans| doctor
  p6 --> nurse
  d6 -->|nights, surgeries, tests| p7((Bill))
  d2 -->|fee| p7
  p7 --> d8[(Money<br/>payments, bills, ledger)]
  d8 --> p8((Report))
  d2 --> p8
  p8 --> owner([Owner])
```

Each piece of work that saves something also writes one line to the change log, which nobody can edit.

## A visit, from booking to payment

```mermaid
sequenceDiagram
  actor Family
  actor Reception
  actor Nurse
  actor Doctor
  participant App
  Family->>App: asks for a time
  Reception->>App: confirms it
  Family->>App: checks in at the entrance
  App-->>Family: a number, and a page that follows the turn
  Nurse->>App: weight and temperature
  App-->>Doctor: next patient, allergies, growth
  Doctor->>App: symptoms and diagnosis
  Doctor->>App: prescription
  App-->>Doctor: warns when a dose is above the limit
  Doctor->>App: signs the note
  Reception->>App: takes the fee
  App-->>Family: receipt, and a prescription with a code to scan
```

## A hospital stay

```mermaid
flowchart LR
  door[Emergency door<br/>name may be unknown] --> level[Level from the signs]
  request[A doctor asks for a bed] --> find
  level --> find[Best bed for everyone who waits]
  find --> warn{May the bed<br/>carry a disease?}
  warn -->|yes| confirm[A clear yes is needed] --> bed
  warn -->|no| bed[In bed]
  bed --> ward[Signs, medicines, notes, tests]
  ward -->|gets worse| mark[Mark on the bed]
  mark --> ward
  ward --> surgery[Surgery, after the safety checklist]
  surgery --> ward
  ward --> home[Goes home]
  home --> clean[Bed waits for cleaning]
  home --> bill[Bill gathers nights, surgeries, tests]
```

## Placing someone in a bed

```mermaid
sequenceDiagram
  actor Nurse
  participant App
  participant DB as MySQL
  Nurse->>App: drags a patient to another bed
  App->>DB: which beds suit this patient, and which carry a risk
  App-->>Nurse: beds that suit stay clear, the safest first
  Nurse->>App: move
  App->>DB: lock the bed and the stay, check again
  alt somebody was faster
    App-->>Nurse: refused, the bed is taken
  else the bed may carry a disease, and nobody said yes
    App-->>Nurse: refused, with the reason
    Nurse->>App: I know this, and choose this bed
  end
  App->>DB: end the old stay, start the new one, write the change log
  App-->>Nurse: moved, and the old bed waits for cleaning
```

## Checking in at the entrance

```mermaid
sequenceDiagram
  actor Family
  participant Gate as Entrance screen
  participant App
  actor Reception
  Note over Gate,App: A manager has opened this device.<br/>It holds no staff session.
  Family->>Gate: phone number and the child's date of birth
  Gate->>App: look for both together
  alt found, with a booking
    App-->>Gate: number and a code to scan
    Gate-->>Family: follow the turn on your phone, without a name
  else found, without a booking
    App-->>Gate: a turn with a doctor who has room, if the owner allows it
  else not found
    Gate->>App: call reception
    App-->>Reception: a family needs help
  end
```

## Suggesting an illness

```mermaid
flowchart TB
  note[The doctor asks about the note] --> read[Find symptoms, and what is absent]
  thermometer[Measured temperature] --> read
  read --> danger{Sign of danger,<br/>or a hot young baby?}
  danger -->|yes| stop[Says so, and offers nothing minor]
  danger -->|no| compare[Compare with known illnesses]
  signed[(The place's own signed notes)] -->|learned again each hour| compare
  compare --> list[Up to four, with a chance and the reasons]
  list -->|the doctor presses one| field[Fills the diagnosis, and saves nothing yet]
```

## The states of a bed

```mermaid
stateDiagram-v2
  READY: Free
  RESERVED: Reserved, from a planned stay
  OCCUPIED: Taken, from an open stay
  CLEANING: Cleaning
  REPAIR: Maintenance
  STOPPED: Broken or removed
  [*] --> READY
  READY --> RESERVED: kept for someone
  READY --> OCCUPIED: someone lies in it
  RESERVED --> OCCUPIED: they arrive
  RESERVED --> READY: no longer needed
  OCCUPIED --> CLEANING: moved or went home
  CLEANING --> READY: clean
  READY --> REPAIR
  REPAIR --> READY: repaired
  READY --> STOPPED
```

A disease may stay on a bed after ordinary cleaning. Its mark goes when a nurse records full disinfection, or when the disease has died out.

## What each role sees

A position can add rights to a role, but never medical or owner rights.

| | Owner, manager | Doctor | Nurse | Reception | Family |
| --- | --- | --- | --- | --- | --- |
| Names, phones and visits | Yes | Yes | Yes | Yes | Own children |
| Measurements and allergies | No | Yes | Yes | No | No |
| Notes, diagnoses and prescriptions | No | Yes | No | No | No |
| Vaccine card | Yes | Yes | Yes | Yes | Own children |
| Vaccine stock | Yes | No | Yes | No | No |
| Who is in which bed | Yes | Yes | Yes | Yes | No |
| Signs, ward medicines and major diseases | No | Yes | Yes | No | No |
| Tests | No | Orders and reads | Enters results | No | No |
| Payments and bills | Yes | No | No | Yes | No |
| Results, staff, settings and the change log | Yes | No | No | No | No |

An owner who is also a doctor sees what a doctor sees. Taken from [`permissions.ts`](../api/src/auth/permissions.ts).
