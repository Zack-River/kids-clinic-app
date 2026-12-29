# Kids Clinic

Clinic management for children, in Arabic and English: booking, a live waiting room, medical notes,
prescriptions checked against the child's weight, vaccines with stock, growth charts, money and a page for parents.

NestJS on Fastify, React, MySQL and Redis, all in Docker.

![A prescription form. The dose is above the limit for the child's weight, and the form asks the doctor for a reason.](docs/screens/dose-warning.png)

> A portfolio project. The clinic and every name in it are invented, no real clinic uses it, and its doses and
> schedules are dummy values, not medical advice.

## What it does

- **It predicts each child's turn** from how long visits really take, and shows the family a time to come instead of a long wait.
- **An entrance screen where families check themselves in,** for a booking or for a turn without one. It uses only the phone number and the child's date of birth, or a code that changes every few minutes.
- **A private page that follows one turn live** on the family's phone, without a name, and says how long they may step out.
- **It finds a better plan when a doctor runs late,** and tells reception which families to call.
- **It plans vaccine catch-up** in the fewest useful visits, and gives the reason for each date.
- **It warns early** about a child leaving their own growth curve, an illness on the rise, and a vaccine that will run out or expire.
- **Booking that cannot double.** Two people asking for the same time at once: one gets it.
- **A waiting room that updates by itself**, with numbers only and no names.
- **Two small games for waiting families.** A code on the screen opens them on a phone, and the page tells the family when its number is called.
- **A dashboard for the owner:** results against the period before, each doctor, busy hours, unpaid visits and what each member of staff did.
- **Control for the owner:** close the clinic for some days, stop online booking, stop refunds at the desk, show families a message, or sign someone out everywhere.
- **Prescriptions checked while they are written** against the child's weight, age and allergies. A match with an allergy is refused, and an unusual dose needs a written reason.
- **Vaccines by batch**, with stock, expiry dates and a list of late children.
- **A change log that cannot be edited.** The database itself refuses every change and delete.
- **Reminders only with consent**, checked again right before sending.
- **Encrypted daily backups**, restored and compared in the tests.

| | |
| --- | --- |
| ![The owner's dashboard](docs/screens/dashboard.png) | ![Reception's list of today's visits, in Arabic](docs/screens/today.png) |
| ![A child's growth over the reference curves](docs/screens/growth.png) | ![The waiting-room screen, with numbers only](docs/screens/waiting-room.png) |
| ![The sign-in page, with a giraffe beside a child](docs/screens/sign-in.png) | <img src="docs/screens/parent-ar.png" alt="A parent's page on a phone, in Arabic" width="260"> |
| <img src="docs/screens/dashboard-phone.png" alt="The dashboard on a phone" width="260"> | <img src="docs/screens/play.png" alt="The game Feed the giraffe on a phone, in Arabic" width="260"> |
| ![The entrance screen, in Arabic](docs/screens/gate.png) | <img src="docs/screens/turn.png" alt="A family follows its turn on a phone, in Arabic" width="260"> |

## How it thinks ahead

Everything runs inside the app, without an outside service. Each method was measured against the simple rule a person would use,
on **invented** clinics, so the numbers show that the method works and not how exact it is in a real clinic.

| Question | This app | Simple rule |
| --- | --- | --- |
| When is my turn? Average error in a usual clinic | 4.6 minutes | 7.5 minutes |
| The doctor starts an hour late. Waiting of all families together | 433 minutes | 751 without a change, 450 when everyone moves by the delay |
| Visits to catch up when several vaccine doses are missing | 4.6 | 5.0 |
| Steady weeks with a false illness warning | 2.5% | 51.4% |
| Vaccine orders that ran short | 2.8% | 24.0% |

It is weak in places too: an illness twice as common as usual is found in only 12% of weeks.
[The methods and their limits](docs/ENGINE.md), and [all results](docs/MEASURED.md).

| | |
| --- | --- |
| ![Today's visits with expected turns, and better times for a doctor who runs late](docs/screens/today-plan.png) | ![Early warnings about growth, an illness and vaccine stock](docs/screens/warnings.png) |

## How it was checked

- 156 written test cases, covered by 408 automated tests in the API, a real browser and the production setup. [Every case and its result](docs/TESTS.md).
- With 100,000 invented children, 95% of searches were answered within 175 ms and bookings within 208 ms, on one ordinary computer. [All times](docs/SPEED.md).
- 37 tables. Each frequent query is tested to use an index. [Why the tables look this way](docs/DATABASE.md).
- Every page is opened in both languages at 12 screen sizes, from a 320-pixel phone to a 2560-pixel screen, and nothing may stick out.

## Start it

This is the whole app, with every feature on. You need Docker and about 2 GB of free memory.

1. Create the `.env` file with new random values.

   ```sh
   {
     echo "DB_PASSWORD=$(openssl rand -hex 12)"
     echo "DB_ROOT_PASSWORD=$(openssl rand -hex 12)"
     echo "APP_KEY=$(openssl rand -hex 32)"
     echo "BACKUP_KEY=$(openssl rand -hex 32)"
     echo "DUMMY_PASSWORD=$(openssl rand -hex 8)"
     echo "PUBLIC_URL=http://localhost:8080"
     echo "SITE_ADDRESS=:8080"
     echo "HTTP_PORT=127.0.0.1:8080"
     echo "HTTPS_PORT=127.0.0.1:8443"
     echo "COOKIE_SECURE=false"
   } > .env
   ```

2. Build and start everything. The first time takes a few minutes.

   ```sh
   docker compose -f compose.prod.yaml up -d --build --wait
   ```

3. Fill it with an invented clinic: 22 children and a month of visits, vaccines and payments.

   ```sh
   docker compose -f compose.prod.yaml exec api node dist/dummy/load.js
   ```

Open http://localhost:8080 and sign in as `owner`, `manager`, `doctor`, `nurse` or `reception`.
All five use the `DUMMY_PASSWORD` in your `.env`.

Parents sign in at http://localhost:8080/parent/sign-in with a phone number and a code. As `reception`, open a child's file and
choose **Sign-in code** beside a guardian to get one.

To start with an empty clinic instead, skip step 3 and follow [PRODUCTION.md](docs/PRODUCTION.md).

## Before a real clinic uses it

- A doctor must enter and approve the dose rules, the vaccine schedule and which vaccines are live.
- Reminders are prepared, and reception sends each one from a WhatsApp link. No company sends them automatically yet.
- The entrance screen is software on a tablet. It opens no door or turnstile.
- Backups stay on the same server until you copy them elsewhere.

[PRODUCTION.md](docs/PRODUCTION.md) has the setup, and [QUESTIONS.md](docs/QUESTIONS.md) the open decisions.

## Documents

| File | What it answers |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts work together, with drawings |
| [DATABASE.md](docs/DATABASE.md), [TABLES.md](docs/TABLES.md) | Why the tables look this way, and what each one holds |
| [ENGINE.md](docs/ENGINE.md), [MEASURED.md](docs/MEASURED.md) | How the predictions work, where they are weak, and what they achieve |
| [PLAN.md](docs/PLAN.md) | The twelve phases and their test cases |
| [PACKAGES.md](docs/PACKAGES.md) | Known faults in packages, and why none reaches a clinic |

## Work on it

`docker compose up -d --wait` starts a second copy that reloads as you edit, at http://localhost:5173, with its own database.
Its API describes itself at http://localhost:4000/api/docs. On Linux, the containers write to this folder as user 1000.

| Task | Command |
| --- | --- |
| Fill it with the invented clinic | `docker compose exec api npm run dummy` |
| Run the API tests | `docker compose exec api npm test` |
| Run the browser tests | `sh scripts/screens.sh` |
| Run every check, about 13 minutes, with Node 22 or later | `sh scripts/check.sh 11` |
| Change the database | See [DATABASE.md](docs/DATABASE.md#changing-it) |

Tests use their own database and never touch your data.

## Licence

[MIT](LICENSE). The growth curves are the [CDC growth charts](https://www.cdc.gov/growthcharts/cdc-data-files.htm) (2000),
free to use. Their use here does not imply endorsement by CDC, HHS or the U.S. Government.

This is a full rebuild of an [earlier Laravel version](https://github.com/Zack-River/Kids-Clinic).
