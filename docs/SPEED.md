# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 82 ms | 149 ms | 300 ms |
| Book a visit | 200 | 5 | 109 ms | 126 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 37 ms | 50 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 104 ms | 138 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 69 ms | 94 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 11 ms | 13 ms | 150 ms |
| Late vaccines | 5 | 1 | 729 ms | 904 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 11 ms | 12 ms | 150 ms |
| The turns of today | 20 | 2 | 8 ms | 214 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 140 ms | 219 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 47 ms | 52 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 68 ms | 169 ms | 500 ms |
| How good the predictions were | 3 | 1 | 7 ms | 1284 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 657 ms | 700 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 12 ms | 14 ms | 150 ms |
| Warnings about illness | 5 | 1 | 133 ms | 136 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 18 ms | 21 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 2474 ms | 2750 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 11 ms | 15 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 54 ms | 59 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 36 ms | 47 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 52 ms | 74 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 11 ms | 14 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 30 ms | 38 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 61 ms | 79 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 67 ms | 72 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 25 ms | 34 ms | 150 ms |
| How full each ward will be | 5 | 1 | 58 ms | 77 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 12 ms | 14 ms | 150 ms |
| One stay | 50 | 5 | 50 ms | 60 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 33 ms | 41 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 604 ms | 721 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 267 ms | 301 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 12 ms | 19 ms | 150 ms |
| The emergency board | 30 | 3 | 35 ms | 60 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 45 ms | 62 ms | 700 ms |
| One bill | 50 | 5 | 21 ms | 31 ms | 300 ms |

- Backup of everything: 7.2 s
- Restore of everything: 92.9 s

Every query in `api/test/queries.ts` used its own index at this size.
