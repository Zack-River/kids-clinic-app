# Kids Clinic

Clinic management for children: families, visits, prescriptions, vaccines and money.
NestJS, React, MySQL and Redis, all in Docker.

**State:** the database is complete and tested. The screens and the API are being built.

## Start

You need Docker only.

1. Copy `.env.example` to `.env` and choose two passwords.
2. Start everything. The first start installs packages.

   ```sh
   docker compose up -d
   ```

3. Load the invented clinic.

   ```sh
   docker compose exec api npm run db:seed
   ```

Open http://localhost:5173. The API answers at http://localhost:4000/api/health.

## Work on it

| Task | Command |
| --- | --- |
| Run the tests | `docker compose exec api npm test` |
| Change the database | Edit `api/prisma/schema.prisma`, then `docker compose exec api npm run db:migrate` |
| See the logs | `docker compose logs -f api` |

Tests empty and refill their own database, `clinic_test`. They never touch `clinic`.

## Database

33 tables, described in [schema.prisma](api/prisma/schema.prisma). Three habits run through it:

- **The database refuses bad data itself.** Links, checks and unique keys cover what can be checked in one row. `api/test/schema.spec.ts` tries each one.
- **Nothing is erased.** Files are archived, doses and expenses are voided with a reason, and payments, stock moves and the audit log cannot be changed at all.
- **Medical rules wait for a doctor.** Dose limits and the vaccine schedule carry their source and stay unused until approved.

Some rules span several rows, so the API must keep them: no double booking, no payment above the fee,
no expired batch, and no message after consent is withdrawn.

Redis holds what may be lost or must expire: sign-in sessions, attempt limits and queued jobs.
