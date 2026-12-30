# Running a real clinic

You need a server with Docker, 2 GB of memory, and a domain that points to it.

## Start

1. Copy `.env.example` to `.env` and fill it in. Keep a second copy of `BACKUP_KEY` away from the server: without it no backup can be read.
2. Start everything. The first start builds the images.

   ```sh
   docker compose -f compose.prod.yaml up -d --build
   ```

3. Make the first owner. The command prints a first password once. Add `--doctor` if the owner sees patients.

   ```sh
   docker compose -f compose.prod.yaml exec api node dist/first-owner.js <username> "<full name>"
   ```

4. Sign in and choose your own password. Open **Set up**, pick the kind of place, and it switches the right parts on and adds a first set of departments, services and positions. Then add staff, doctor hours and settings.
5. Enter the clinic's medicines, dose rules, the pairs that do not go together, and vaccines. A doctor must approve the rules and the schedule before they are used.

The clinic starts empty. To look around first, set `DUMMY_PASSWORD` in `.env` and load the dummy data with the command in the [README](../README.md#start-it). It refuses a clinic that holds data, and `--hospital` refuses one that holds anything but invented data.

For a hospital, also enter the rooms and beds, theatres and machines, procedures, tests with the laboratory's own limits, and insurers. A doctor must approve the early-warning score, the emergency levels, the surgery checklist and every limit before staff rely on them.

## Update

```sh
docker compose -f compose.prod.yaml exec backup /backup/backup.sh
git pull
docker compose -f compose.prod.yaml up -d --build
```

## Backups

- One a day, encrypted before it touches the disk. The newest 14 are kept.
- They hold the database and the uploaded files.
- The dashboard warns the owner when the last one is older than 26 hours. With `ALERT_URL` set, a message goes there too.
- **They are on the same server.** Copy the `backups` volume to another place each day. The files are encrypted, so any storage will do.

List them:

```sh
docker compose -f compose.prod.yaml exec backup ls /data/backups
```

Put one back. This replaces everything now in the database:

```sh
docker compose -f compose.prod.yaml stop api
docker compose -f compose.prod.yaml run --rm backup /backup/restore.sh <name from the list>
docker compose -f compose.prod.yaml start api
```

A changed backup, or a wrong key, is refused before anything is written.

## Watch

`https://<your domain>/api/health` answers 200 while the database and Redis work, and 503 when one is away.

```sh
docker compose -f compose.prod.yaml logs -f api
```
