# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 76 ms | 129 ms | 300 ms |
| Book a visit | 200 | 5 | 106 ms | 153 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 37 ms | 58 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 107 ms | 153 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 241 ms | 340 ms | 1500 ms |
| Late vaccines | 5 | 1 | 819 ms | 854 ms | 3000 ms |
| The turns of today | 20 | 2 | 10 ms | 289 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 134 ms | 198 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 43 ms | 44 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 65 ms | 191 ms | 500 ms |
| How good the predictions were | 3 | 1 | 8 ms | 1198 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 711 ms | 721 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 110 ms | 118 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2134 ms | 2410 ms | 5000 ms |
| The map of 1,000 beds | 30 | 3 | 108 ms | 142 ms | 1000 ms |
| The marks on 1,000 beds | 15 | 3 | 116 ms | 139 ms | 1500 ms |
| Everyone who waits for a bed | 30 | 3 | 32 ms | 38 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 40 ms | 50 ms | 5000 ms |
| How full each ward will be | 5 | 1 | 63 ms | 74 ms | 3000 ms |
| One stay | 50 | 5 | 43 ms | 53 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 44 ms | 52 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 597 ms | 738 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 306 ms | 345 ms | 2000 ms |
| The emergency board | 30 | 3 | 46 ms | 87 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 40 ms | 48 ms | 700 ms |
| One bill | 50 | 5 | 22 ms | 24 ms | 300 ms |

- Backup of everything: 7.2 s
- Restore of everything: 91.6 s

Every query in `api/test/queries.ts` used its own index at this size.
