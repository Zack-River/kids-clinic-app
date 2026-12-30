# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 74 ms | 137 ms | 300 ms |
| Book a visit | 200 | 5 | 107 ms | 128 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 36 ms | 54 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 98 ms | 130 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 71 ms | 83 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 14 ms | 19 ms | 150 ms |
| Late vaccines | 5 | 1 | 669 ms | 899 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 11 ms | 12 ms | 150 ms |
| The turns of today | 20 | 2 | 9 ms | 227 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 121 ms | 186 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 46 ms | 51 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 65 ms | 175 ms | 500 ms |
| How good the predictions were | 3 | 1 | 8 ms | 1416 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 652 ms | 711 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 13 ms | 15 ms | 150 ms |
| Warnings about illness | 5 | 1 | 102 ms | 105 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 10 ms | 12 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 2145 ms | 2505 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 11 ms | 22 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 62 ms | 64 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 43 ms | 53 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 54 ms | 75 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 13 ms | 20 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 33 ms | 48 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 64 ms | 89 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 67 ms | 99 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 27 ms | 32 ms | 150 ms |
| How full each ward will be | 5 | 1 | 57 ms | 75 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 12 ms | 12 ms | 150 ms |
| One stay | 50 | 5 | 48 ms | 62 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 33 ms | 45 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 581 ms | 748 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 290 ms | 301 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 17 ms | 25 ms | 150 ms |
| The emergency board | 30 | 3 | 33 ms | 42 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 38 ms | 46 ms | 700 ms |
| One bill | 50 | 5 | 24 ms | 33 ms | 300 ms |

- Backup of everything: 7.0 s
- Restore of everything: 91.8 s

Every query in `api/test/queries.ts` used its own index at this size.
