# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 128 ms | 299 ms | 300 ms |
| Book a visit | 200 | 5 | 154 ms | 204 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 57 ms | 87 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 141 ms | 200 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 135 ms | 182 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 15 ms | 17 ms | 150 ms |
| Late vaccines | 5 | 1 | 1050 ms | 1173 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 17 ms | 22 ms | 150 ms |
| The turns of today | 20 | 2 | 15 ms | 458 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 176 ms | 244 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 70 ms | 88 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 93 ms | 231 ms | 500 ms |
| How good the predictions were | 3 | 1 | 14 ms | 1987 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 1029 ms | 1232 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 21 ms | 28 ms | 150 ms |
| Warnings about illness | 5 | 1 | 159 ms | 194 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 22 ms | 28 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 2909 ms | 3641 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 24 ms | 34 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 147 ms | 151 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 84 ms | 128 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 76 ms | 170 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 15 ms | 19 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 45 ms | 75 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 76 ms | 124 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 132 ms | 149 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 41 ms | 60 ms | 150 ms |
| How full each ward will be | 5 | 1 | 87 ms | 107 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 16 ms | 27 ms | 150 ms |
| One stay | 50 | 5 | 82 ms | 105 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 53 ms | 64 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 857 ms | 1055 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 398 ms | 412 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 16 ms | 39 ms | 150 ms |
| The emergency board | 30 | 3 | 62 ms | 101 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 63 ms | 92 ms | 700 ms |
| One bill | 50 | 5 | 34 ms | 39 ms | 300 ms |

- Backup of everything: 12.1 s
- Restore of everything: 139.8 s

Every query in `api/test/queries.ts` used its own index at this size.
