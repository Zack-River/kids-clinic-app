# Kids Clinic

Clinic management for children: families, booking, a live waiting room, medical notes, safe prescriptions,
vaccines with stock, growth charts, money, reminders and a page for parents. In Arabic and English.

NestJS on Fastify, React, MySQL and Redis, all in Docker.

The demo clinic and every name in it are invented. It gives no medical advice.

## What it does

- **Booking that cannot double.** Two people asking for the same time at once: one gets it.
- **A waiting room that updates by itself**, with numbers only and no names.
- **Prescriptions checked while they are written** against the child's weight, age and allergies. A match with an allergy is refused, and an unusual dose needs a written reason.
- **Vaccines by batch**, with stock, expiry dates and a list of late children.
- **A change log that cannot be edited**, even through the database.
- **Reminders only with consent**, checked again right before sending.
- **Encrypted daily backups**, restored and compared in the tests.

## Start the demo

You need Docker only.

1. Copy `.env.example` to `.env` and fill in its first three values.
2. Start everything. The first start installs packages.

   ```sh
   docker compose up -d
   ```

3. Load the invented clinic.

   ```sh
   docker compose exec api npm run demo:reset
   ```

Open http://localhost:5173 and choose a role. The API describes itself at http://localhost:4000/api/docs.

For a real clinic, see [PRODUCTION.md](docs/PRODUCTION.md).

## Documents

| File | What it answers |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts work together, with drawings |
| [DATABASE.md](docs/DATABASE.md), [TABLES.md](docs/TABLES.md) | Why the tables look this way, and what each one holds |
| [PLAN.md](docs/PLAN.md) | The ten phases and their test cases |
| [TESTS.md](docs/TESTS.md) | The latest result of every case |
| [SPEED.md](docs/SPEED.md) | Times measured with 100,000 children |
| [PACKAGES.md](docs/PACKAGES.md) | Known faults in packages, and why none reaches a clinic |
| [QUESTIONS.md](docs/QUESTIONS.md) | What still needs a decision |

## Work on it

| Task | Command |
| --- | --- |
| Run the API tests | `docker compose exec api npm test` |
| Run the browser tests | `sh scripts/screens.sh` |
| Run every check, about 6 minutes | `sh scripts/check.sh 9` |
| Change the database | See [DATABASE.md](docs/DATABASE.md#changing-it) |

Tests use their own database and never touch the demo.
