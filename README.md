# Kids Clinic

One app for any medical place, from one doctor's clinic to a hospital, in Arabic and English. The owner picks the kind of
place, and it becomes a children's clinic, a dentist, an eye clinic, a centre with many specialities, or a hospital with
wards, beds, theatres, an emergency department, a laboratory and insurers.

NestJS on Fastify, React, MySQL and Redis, all in Docker.

![A prescription form. The dose is above the limit for the child's weight, and the form asks the doctor for a reason.](docs/screens/dose-warning.png)

> A portfolio project. The clinic and every name in it are invented, no real clinic uses it, and its doses and
> schedules are dummy values, not medical advice.

First built in Laravel as [freelance work](https://github.com/Zack-River/Kids-Clinic), then rebuilt in NestJS and React in December 2026.

## One app, any place

![Set up: the kind of place, the parts that are on, and the colours](docs/screens/setup.png)

- **Twelve ready-made starts.** Each one switches the right parts on, and adds departments, services, prices, positions and questions. Everything can be changed afterwards.
- **Eight parts that go on and off:** vaccines, growth, games, beds, surgery, emergency, tests, and bills with insurers. A part that is off is gone from the screens and refused by the API.
- **The place's own questions**, such as a tooth number or the pressure of an eye, with a type, limits and a department.
- **Positions with their own permissions**, such as a bed manager or a head nurse, on top of five roles.
- **Six colour themes**, the place's own name, and wording for children or for everyone.

## In a hospital

| | |
| --- | --- |
| ![The map of rooms, with a dot for each bed](docs/screens/beds.png) | ![A room, with each bed in the colour of its state](docs/screens/room.png) |
| ![The surgery plan beside first come, first served](docs/screens/surgery-plan.png) | ![The emergency board, in the order to be seen](docs/screens/emergency.png) |
| ![A nurse's work: signs and medicines that are due, in Arabic](docs/screens/ward-work.png) | ![The next two weeks of every bed](docs/screens/timeline.png) |
| ![Rooms where a major disease gathers](docs/screens/diseases.png) | ![A warning before a patient is moved beside someone with COVID-19](docs/screens/bed-warning.png) |

- **Beds.** A live map of rooms, and a drawn bed for each real one: red when taken or reserved, green when free, yellow in cleaning or maintenance, grey when broken or removed. A small mark shows nurses and doctors who is at risk, or has late signs or a late medicine. A patient is moved by dragging them to another bed, and only beds that suit them take them. Stays run from the request to the discharge, and the app finds the best bed for everyone who waits.
- **Major diseases, from bed to bed.** Each bed remembers who lay in it and which major diseases they had. One case leads to everyone who shared a room or took the bed next, and rooms with more cases than chance explains are named. [How, and where it is weak](docs/ENGINE.md#major-diseases-from-bed-to-bed).
- **A warning before someone is placed.** A bed that may still carry a disease is marked, and taking it needs a clear yes. It is safe again once a nurse records full disinfection.
- **A timeline of every bed** for the next two weeks: who is in, who comes next, and where the two clash.
- **The ward.** Vital signs with an early-warning score, medicines with due times and dose checks, and notes.
- **Medicines that do not go together.** A prescription or a ward order is compared with everything the patient already takes, from any doctor here, also for days after it ends. [How](docs/ENGINE.md#medicines-that-harm-together).
- **Surgery.** A theatre, a person, a patient or a machine is never booked twice, and no patient enters or leaves before the safety checklist allows it.
- **A planner for theatres** that learns how long surgeries really take and finds a better order for everyone who waits.
- **Emergency.** Someone unknown is cared for at once and named later, the signs advise a level, and one step sends them to a ward.
- **Tests.** Results are marked low, high or critical, and stay on the doctor's list until they are read.
- **Bills.** Nights, surgeries and tests are gathered by themselves, the insurer's part is worked out, and the rest is paid in pieces.

## For every clinic

- **It predicts each child's turn** from how long visits really take, and shows the family a time to come instead of a long wait.
- **An entrance screen where families check themselves in,** for a booking or for a turn without one. It uses only the phone number and the child's date of birth, or a code that changes every few minutes.
- **A private page that follows one turn live** on the family's phone, without a name, and says how long they may step out.
- **It finds a better plan when a doctor runs late,** and tells reception which families to call.
- **It plans vaccine catch-up** in the fewest useful visits, and gives the reason for each date.
- **It suggests what minor symptoms may be,** when the doctor asks. It reads the note in Arabic, Egyptian or English, learns from the place's own signed notes, and offers nothing minor beside a sign of danger. [How, and where it is weak](docs/ENGINE.md#what-the-symptoms-may-be).
- **It warns early** about a child leaving their own growth curve, an illness on the rise, and a vaccine that will run out or expire.
- **Booking that cannot double.** Two people asking for the same time at once: one gets it.
- **A waiting room that updates by itself**, with numbers only and no names.
- **Two small games for waiting families.** A code on the screen opens them on a phone, and the page tells the family when its number is called.
- **A dashboard for the owner:** results against the period before, each doctor, busy hours, unpaid visits and what each member of staff did.
- **Control for the owner:** close the clinic for some days, stop online booking, stop refunds at the desk, show families a message, or sign someone out everywhere.
- **Prescriptions checked while they are written** against the child's weight, age and allergies. A match with an allergy is refused, and an unusual dose needs a written reason.
- **Vaccines by batch**, with stock, expiry dates and a list of late children.
- **Quick at any size.** Slow answers are kept in Redis, encrypted, and end the moment their data changes. [Measured with 120,000 patients](docs/SPEED.md).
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
| Patients who got a bed, with as many free beds as patients | 92.5% | 88.4% |
| Days late in a busy week of 45 surgeries, urgent ones counted five times | 4.3 | 61.8 in the order asked, 7.8 by the wanted day |
| Longest waits of the least urgent in emergency (95% within) | 233 minutes | 419 |

It is weak in places too: an illness twice as common as usual is found in only 12% of weeks, and the fairer emergency
order lets fewer patients of level 3 be seen within their hour (72% against 97%).
[The methods and their limits](docs/ENGINE.md), and [all results](docs/MEASURED.md).

| | |
| --- | --- |
| ![Today's visits with expected turns, and better times for a doctor who runs late](docs/screens/today-plan.png) | ![Early warnings about growth, an illness and vaccine stock](docs/screens/warnings.png) |

## How it was checked

- 238 written test cases, covered by 586 automated tests in the API, a real browser and the production setup. [Every case and its result](docs/TESTS.md).
- With 120,000 invented patients and 1,000 beds, 95% of searches were answered within 300 ms, bookings within 210 ms and the map of all beds within 160 ms, on one ordinary computer. Times change with each run; the last full checks all met these. [All times](docs/SPEED.md).
- 69 tables. Each frequent query is tested to use an index. [Why the tables look this way](docs/DATABASE.md).
- Every page is opened in both languages at 12 screen sizes, from a 320-pixel phone to a 2560-pixel screen, and nothing may stick out.

## Start it

This is the whole app, with every feature on. You need Docker and about 2 GB of free memory.

### In one command

On an amd64 (x86) computer, the finished images start from any folder:

```sh
docker compose -f oci://docker.io/zackriver/kids-clinic up -d --wait -y
```

Open http://localhost:5300. The first start makes its own secrets and tables and an invented hospital, which takes a minute or two.
Sign in as `owner`, `manager`, `doctor`, `nurse` or `reception`. All five have the password that this shows:

```sh
docker compose -p kids-clinic-app exec api cat /keys/password
```

`docker compose -p kids-clinic-app down` stops it and keeps the data. Add `--volumes` to delete the data too.
The [Docker Hub page](https://hub.docker.com/r/zackriver/kids-clinic) says what each container does. `sh scripts/images.sh` builds the images from this code.

### Built from this code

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

3. Fill it with an invented clinic: 22 children and a month of visits, vaccines and payments. Add `--hospital` at the end for a whole hospital: wards, theatres, an emergency department and four months of work.

   ```sh
   docker compose -f compose.prod.yaml exec api node dist/dummy/load.js
   ```

Open http://localhost:8080 and sign in as `owner`, `manager`, `doctor`, `nurse` or `reception`.
All five use the `DUMMY_PASSWORD` in your `.env`.

The invented day is built around the moment you load it, so it looks old a day later. This builds it again for today:

```sh
docker compose -f compose.prod.yaml exec api node dist/dummy/load.js --renew
```

It removes whatever you changed or added while trying the app. It refuses a clinic that may hold real people.

Parents sign in at http://localhost:8080/parent/sign-in with a phone number and a code. As `reception`, open a child's file and
choose **Sign-in code** beside a guardian to get one.

To start with an empty clinic instead, skip step 3 and follow [PRODUCTION.md](docs/PRODUCTION.md).

## Before a real clinic uses it

- A doctor must enter and approve the dose rules, the medicines that do not go together, the vaccine schedule and which vaccines are live.
- Reminders are prepared, and reception sends each one from a WhatsApp link. No company sends them automatically yet.
- A hospital must approve the early-warning score, the emergency levels, the surgery checklist and the laboratory limits.
- Results and claims are entered by hand. No machine or insurer is connected.
- The entrance screen is software on a tablet. It opens no door or turnstile.
- Backups stay on the same server until you copy them elsewhere.

[PRODUCTION.md](docs/PRODUCTION.md) has the setup, and [QUESTIONS.md](docs/QUESTIONS.md) the open decisions.

## Documents

| File | What it answers |
| --- | --- |
| [SCREENS.md](docs/SCREENS.md) | A picture of every page, 102 in all, and who can open it |
| [DIAGRAMS.md](docs/DIAGRAMS.md) | The whole system in drawings: people, server, data flow, database, important steps |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts work together, with drawings |
| [DATABASE.md](docs/DATABASE.md), [TABLES.md](docs/TABLES.md) | Why the tables look this way, and what each one holds. [All 69 on one drawing](docs/database.svg) |
| [ENGINE.md](docs/ENGINE.md), [MEASURED.md](docs/MEASURED.md) | How the predictions work, where they are weak, and what they achieve |
| [PLAN.md](docs/PLAN.md) | The seventeen phases and their test cases |
| [PACKAGES.md](docs/PACKAGES.md) | Known faults in packages, and why none reaches a clinic |

## Work on it

`docker compose up -d --wait` starts a second copy that reloads as you edit, at http://localhost:5173, with its own database.
Its API describes itself at http://localhost:4000/api/docs. On Linux, the containers write to this folder as user 1000.

| Task | Command |
| --- | --- |
| Fill it with the invented clinic | `docker compose exec api npm run dummy` |
| Run the API tests | `docker compose exec api npm test` |
| Run the browser tests | `sh scripts/screens.sh` |
| Run every check, about 18 minutes, with Node 22 or later | `sh scripts/check.sh 16` |
| Change the database | See [DATABASE.md](docs/DATABASE.md#changing-it) |

Tests use their own database and never touch your data.

## Licence

All rights reserved. The code is here to read, not to use. See [LICENSE](LICENSE). The growth curves are the [CDC growth charts](https://www.cdc.gov/growthcharts/cdc-data-files.htm) (2000),
free to use. Their use here does not imply endorsement by CDC, HHS or the U.S. Government.

This is a full rebuild of an [earlier Laravel version](https://github.com/Zack-River/Kids-Clinic).
