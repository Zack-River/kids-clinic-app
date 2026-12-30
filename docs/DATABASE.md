# Database

MySQL 8.4 with InnoDB. [All tables on one page](TABLES.md#all-tables-on-one-page), then each part with its columns, are in [TABLES.md](TABLES.md), and the source is
[schema.prisma](../api/prisma/schema.prisma).

## The main path

```mermaid
erDiagram
  patients ||--o{ patient_guardians : has
  guardians ||--o{ patient_guardians : "cares for"
  patient_guardians ||--o{ consents : gives
  patients ||--o{ visits : attends
  users ||--o{ visits : sees
  visits ||--o| measurements : "measured in"
  visits ||--o| consultations : "written in"
  visits ||--o{ payments : "paid by"
  consultations ||--o{ diagnoses : names
  consultations ||--o{ prescriptions : orders
  prescriptions ||--|{ prescription_items : lists
  patients ||--o{ vaccinations : receives
  vaccine_batches |o--o{ vaccinations : "comes from"
  vaccine_batches ||--o{ stock_moves : "counted by"
  consents ||--o{ messages : allows
```

## The hospital

```mermaid
erDiagram
  departments ||--o{ rooms : has
  rooms ||--o{ beds : holds
  patients ||--o{ admissions : "stays in"
  admissions ||--o{ bed_stays : "lies in turn in"
  beds ||--o{ bed_stays : "taken by"
  admissions ||--o{ vital_signs : "followed by"
  admissions ||--o{ ward_medicines : gets
  ward_medicines ||--o{ ward_doses : "given as"
  procedures ||--o{ surgeries : "done as"
  theatres |o--o{ surgeries : hosts
  surgeries ||--o{ surgery_members : "done by"
  surgeries ||--o{ safety_checks : "made safe by"
  patients |o--o{ emergency_cases : "arrives as"
  test_types ||--o{ test_orders : "asked as"
  patients ||--o{ bills : owes
  bills ||--|{ bill_lines : lists
  insurers ||--o{ policies : covers
  policies |o--o{ bills : "helps to pay"
```

- **A move between beds is a new row.** `bed_stays` keeps where a patient lay and when, so nights are billed from facts.
- **An emergency case may have no patient.** Someone unknown is cared for first and linked to a file later.
- **Answers to the clinic's own questions** are rows in `custom_answers`, not columns, so a new question needs no migration.

## Normal form

Every table is in third normal form: a fact is written once, in the table of the thing it describes.

- **Lists are rows, not text.** Diagnoses, prescription items, ingredients and doctor hours each have a table.
- **Links between two things have their own table.** `patient_guardians` says who a child's guardians are, and `medicine_ingredients` what a medicine holds.
- **Sums are not stored.** What a visit still owes is its fee minus its payments. The doses left in a batch are the sum of its stock moves.
- **Age is not stored.** It comes from the birth date.
- **A link never repeats what it can reach.** A prescription points to its note, the note to its visit, and the visit to the child.

### Copies that are there on purpose

| Copy | Reason |
| --- | --- |
| `prescription_items.medicine_name`, `dose_text` | An old prescription must print as it was signed, even if the medicine is renamed |
| `prescriptions.weight_kg` | The weight the dose was checked with |
| `visits.fee` | A new price must not change old visits |
| `audit_logs.actor_name` | The log stays readable, and also keeps names that failed to sign in |
| `patients.search_name`, `guardians.search_name` | The same name without Arabic spelling differences, for the search index |
| `consultations.doctor_id`, `prescriptions.doctor_id` | The person who wrote it, who may not be the one it was booked with |
| `queue_days.last_number` | One row to lock, so two patients never get the same number |
| `patient_id` beside a link, in `attachments`, `vaccinations`, `messages` and `consents` | Part of a double key: the database itself refuses a file or a consent of another child |

## Rules the database keeps by itself

`api/test/schema.spec.ts` tries each one with a good row and a bad row.

- Links refuse a delete. Nothing disappears because something else did.
- Checks refuse impossible rows, such as a visit that ends before it starts, a payment of zero, or a completed visit without a time.
- `payments`, `stock_moves` and `audit_logs` refuse every change and delete, through triggers.
- Unique keys stop double work: a payment sent twice, a second dose with the same number, a queue number used twice.

Rules over several rows are kept by the API inside one transaction that locks first:
no double booking, no payment above the fee, no dose from an empty batch.
Locks are always taken in the same order: doctor, child, visit.

## Indexes

Each index serves a query that runs often. The full list is in [TABLES.md](TABLES.md#frequent-queries-and-their-indexes).

- **Order of columns.** What is compared with `=` comes first, then the range or the order. `(doctor_id, starts_at)` finds one doctor's day already sorted.
- **Names** use a full-text index over the cleaned name, so any word may be typed first.
- **Phones** are stored in one international form, so the beginning of a number can use a normal index.
- **`(batch_id, change_by)`** holds everything the stock sum needs, so the table itself is not read.
- **Reports read only the index.** `visits(starts_at, status, checked_in_at, called_at)` and `payments(paid_at, amount)` hold all that a month's figures need. With 330,000 visits, the busy hours went from 49 to 25 ms and the income from 21 to 6 ms. Each replaced a shorter index, so writing costs little more.
- **Who is in bed now** has `(status, starts_at)`. It reads the 564 open stays, not all 13,576.
- **Lists turn pages by the last id seen**, so page 500 costs the same as page 1.

Measured times with 120,000 patients and 1,000 beds are in [SPEED.md](SPEED.md). The first measurement found one slow search:
a phone number read every family, because one condition covered two tables. It now asks each index on its own,
and 95% of searches went from 1430 ms to under 100 ms in the next measurement. Later runs were slower, up to 243 ms: SPEED.md has the last one.

## The view `bed_risks`

Four parts of the app ask the same question: may this bed still carry a disease? The view answers it once, from the stays, the cases
and the days each disease survives. It stores nothing. [How it is used](ENGINE.md#a-warning-before-someone-is-placed).

## Changing it

1. Edit `api/prisma/schema.prisma`.
2. Run `sh scripts/migration.sh <name>` and add any `CHECK` by hand to the file it prints.
3. Add a row for each new check to `api/test/schema.spec.ts`, and each new frequent query to `api/test/queries.ts`.
