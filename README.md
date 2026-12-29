# Kids Clinic

Clinic management for children, in Arabic and English: booking, a live waiting room, medical notes,
prescriptions checked against the child's weight, vaccines with stock, growth charts, money and a page for parents.

NestJS on Fastify, React, MySQL and Redis, all in Docker.

![A prescription form. The dose is above the limit for the child's weight, and the form asks the doctor for a reason.](docs/screens/dose-warning.png)

> A portfolio project. The clinic and every name in it are invented, no real clinic uses it, and its doses and
> schedules are demo values, not medical advice.

## What it does

- **Booking that cannot double.** Two people asking for the same time at once: one gets it.
- **A waiting room that updates by itself**, with numbers only and no names.
- **Prescriptions checked while they are written** against the child's weight, age and allergies. A match with an allergy is refused, and an unusual dose needs a written reason.
- **Vaccines by batch**, with stock, expiry dates and a list of late children.
- **A change log that cannot be edited.** The database itself refuses every change and delete.
- **Reminders only with consent**, checked again right before sending.
- **Encrypted daily backups**, restored and compared in the tests.

| | |
| --- | --- |
| ![The owner's dashboard](docs/screens/dashboard.png) | ![Reception's list of today's visits](docs/screens/today.png) |
| ![A child's growth over the reference curves](docs/screens/growth.png) | <img src="docs/screens/parent-ar.png" alt="A parent's page on a phone, in Arabic" width="260"> |

## How it was checked

- 122 written test cases, covered by 285 automated tests in the API, a real browser and the production setup. [Every case and its result](docs/TESTS.md).
- With 100,000 invented children, 95% of searches were answered within 81 ms and bookings within 141 ms, on one ordinary computer. [All times](docs/SPEED.md).
- 35 tables. Each frequent query is tested to use an index. [Why the tables look this way](docs/DATABASE.md).

## Start the demo

You need Docker, and about 2 GB of free memory.

1. Create the `.env` file with new random values.

   ```sh
   {
     echo "DB_PASSWORD=$(openssl rand -hex 12)"
     echo "DB_ROOT_PASSWORD=$(openssl rand -hex 12)"
     echo "APP_KEY=$(openssl rand -hex 32)"
   } > .env
   ```

2. Start everything. The first start installs packages and takes a few minutes.

   ```sh
   docker compose up -d --wait
   ```

3. Load the invented clinic.

   ```sh
   docker compose exec api npm run demo:reset
   ```

Open http://localhost:5173 and choose a role. No password is needed.
The API describes itself at http://localhost:4000/api/docs.

On Linux, the containers write to this folder as user 1000.

## Before a real clinic uses it

- A doctor must enter and approve the dose rules and the vaccine schedule.
- Messages are prepared and shown, but no SMS or WhatsApp company is connected.
- Backups stay on the same server until you copy them elsewhere.

[PRODUCTION.md](docs/PRODUCTION.md) has the setup, and [QUESTIONS.md](docs/QUESTIONS.md) the open decisions.

## Documents

| File | What it answers |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts work together, with drawings |
| [DATABASE.md](docs/DATABASE.md), [TABLES.md](docs/TABLES.md) | Why the tables look this way, and what each one holds |
| [PLAN.md](docs/PLAN.md) | The ten phases and their test cases |
| [PACKAGES.md](docs/PACKAGES.md) | Known faults in packages, and why none reaches a clinic |

## Work on it

| Task | Command |
| --- | --- |
| Run the API tests | `docker compose exec api npm test` |
| Run the browser tests | `sh scripts/screens.sh` |
| Run every check, about 6 minutes, with Node 22 or later | `sh scripts/check.sh 9` |
| Change the database | See [DATABASE.md](docs/DATABASE.md#changing-it) |

Tests use their own database and never touch the demo.

## Licence

[MIT](LICENSE). The growth curves are the [CDC growth charts](https://www.cdc.gov/growthcharts/cdc-data-files.htm) (2000),
free to use. Their use here does not imply endorsement by CDC, HHS or the U.S. Government.

This is a full rebuild of an [earlier Laravel version](https://github.com/Zack-River/Kids-Clinic).
