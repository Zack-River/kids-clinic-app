# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 84 ms | 143 ms | 300 ms |
| Book a visit | 200 | 5 | 111 ms | 148 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 33 ms | 43 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 93 ms | 115 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 324 ms | 615 ms | 1500 ms |
| Late vaccines | 5 | 1 | 650 ms | 999 ms | 3000 ms |
| The turns of today | 20 | 2 | 10 ms | 232 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 150 ms | 207 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 46 ms | 60 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 67 ms | 192 ms | 500 ms |
| How good the predictions were | 3 | 1 | 7 ms | 1278 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 725 ms | 801 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 102 ms | 105 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2340 ms | 2519 ms | 5000 ms |
| The map of 1,000 beds | 30 | 3 | 103 ms | 149 ms | 1000 ms |
| The marks on 1,000 beds | 15 | 3 | 96 ms | 144 ms | 1500 ms |
| Everyone who waits for a bed | 30 | 3 | 30 ms | 37 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 40 ms | 56 ms | 5000 ms |
| How full each ward will be | 5 | 1 | 55 ms | 68 ms | 3000 ms |
| One stay | 50 | 5 | 45 ms | 64 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 30 ms | 36 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 631 ms | 648 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 270 ms | 423 ms | 2000 ms |
| The emergency board | 30 | 3 | 44 ms | 68 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 44 ms | 60 ms | 700 ms |
| One bill | 50 | 5 | 23 ms | 34 ms | 300 ms |

- Backup of everything: 7.2 s
- Restore of everything: 97.5 s

Every query in `api/test/queries.ts` used its own index at this size.
