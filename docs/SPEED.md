# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 77 ms | 130 ms | 300 ms |
| Book a visit | 200 | 5 | 104 ms | 124 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 38 ms | 49 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 105 ms | 153 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 81 ms | 95 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 11 ms | 13 ms | 150 ms |
| Late vaccines | 5 | 1 | 779 ms | 1182 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 13 ms | 14 ms | 150 ms |
| The turns of today | 20 | 2 | 9 ms | 251 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 137 ms | 179 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 47 ms | 53 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 71 ms | 166 ms | 500 ms |
| How good the predictions were | 3 | 1 | 7 ms | 1464 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 635 ms | 663 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 13 ms | 15 ms | 150 ms |
| Warnings about illness | 5 | 1 | 115 ms | 120 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 11 ms | 14 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 2152 ms | 2364 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 13 ms | 15 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 55 ms | 62 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 42 ms | 69 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 48 ms | 60 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 11 ms | 13 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 37 ms | 48 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 64 ms | 106 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 72 ms | 99 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 26 ms | 33 ms | 150 ms |
| How full each ward will be | 5 | 1 | 70 ms | 84 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 11 ms | 16 ms | 150 ms |
| One stay | 50 | 5 | 40 ms | 49 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 27 ms | 49 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 619 ms | 743 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 252 ms | 269 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 10 ms | 19 ms | 150 ms |
| The emergency board | 30 | 3 | 37 ms | 60 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 51 ms | 67 ms | 700 ms |
| One bill | 50 | 5 | 24 ms | 42 ms | 300 ms |

- Backup of everything: 8.2 s
- Restore of everything: 91.2 s

Every query in `api/test/queries.ts` used its own index at this size.
