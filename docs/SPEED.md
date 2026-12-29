# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 75 ms | 146 ms | 300 ms |
| Book a visit | 200 | 5 | 106 ms | 127 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 34 ms | 46 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 99 ms | 132 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 289 ms | 402 ms | 1500 ms |
| Late vaccines | 5 | 1 | 711 ms | 972 ms | 3000 ms |
| The turns of today | 20 | 2 | 12 ms | 293 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 159 ms | 255 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 61 ms | 65 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 80 ms | 246 ms | 500 ms |
| How good the predictions were | 3 | 1 | 9 ms | 1471 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 759 ms | 778 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 107 ms | 126 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2113 ms | 2456 ms | 5000 ms |
| The map of 1,000 beds | 30 | 3 | 108 ms | 163 ms | 1000 ms |
| The marks on 1,000 beds | 15 | 3 | 139 ms | 163 ms | 1500 ms |
| Everyone who waits for a bed | 30 | 3 | 31 ms | 35 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 41 ms | 69 ms | 5000 ms |
| How full each ward will be | 5 | 1 | 65 ms | 90 ms | 3000 ms |
| One stay | 50 | 5 | 54 ms | 70 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 43 ms | 55 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 616 ms | 771 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 269 ms | 321 ms | 2000 ms |
| The emergency board | 30 | 3 | 68 ms | 81 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 41 ms | 45 ms | 700 ms |
| One bill | 50 | 5 | 23 ms | 32 ms | 300 ms |

- Backup of everything: 7.0 s
- Restore of everything: 92.5 s

Every query in `api/test/queries.ts` used its own index at this size.
