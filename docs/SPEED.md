# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 126 ms | 233 ms | 300 ms |
| Book a visit | 200 | 5 | 138 ms | 183 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 53 ms | 71 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 175 ms | 210 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 165 ms | 177 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 20 ms | 23 ms | 150 ms |
| Late vaccines | 5 | 1 | 1073 ms | 1464 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 24 ms | 31 ms | 150 ms |
| The turns of today | 20 | 2 | 16 ms | 437 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 233 ms | 312 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 84 ms | 143 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 106 ms | 296 ms | 500 ms |
| How good the predictions were | 3 | 1 | 10 ms | 2044 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 980 ms | 1031 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 20 ms | 25 ms | 150 ms |
| Warnings about illness | 5 | 1 | 201 ms | 249 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 25 ms | 28 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 3027 ms | 3678 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 16 ms | 20 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 76 ms | 116 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 66 ms | 86 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 66 ms | 98 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 16 ms | 26 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 48 ms | 66 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 88 ms | 129 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 110 ms | 145 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 42 ms | 63 ms | 150 ms |
| How full each ward will be | 5 | 1 | 92 ms | 115 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 16 ms | 18 ms | 150 ms |
| One stay | 50 | 5 | 79 ms | 99 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 46 ms | 55 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 888 ms | 995 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 429 ms | 481 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 26 ms | 29 ms | 150 ms |
| The emergency board | 30 | 3 | 74 ms | 100 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 64 ms | 91 ms | 700 ms |
| One bill | 50 | 5 | 36 ms | 54 ms | 300 ms |

- Backup of everything: 10.8 s
- Restore of everything: 133.4 s

Every query in `api/test/queries.ts` used its own index at this size.
