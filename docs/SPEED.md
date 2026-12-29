# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 85 ms | 140 ms | 300 ms |
| Book a visit | 200 | 5 | 116 ms | 149 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 39 ms | 50 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 101 ms | 136 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 284 ms | 398 ms | 1500 ms |
| Late vaccines | 5 | 1 | 735 ms | 955 ms | 3000 ms |
| The turns of today | 20 | 2 | 13 ms | 277 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 154 ms | 225 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 55 ms | 66 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 85 ms | 190 ms | 500 ms |
| How good the predictions were | 3 | 1 | 11 ms | 1289 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 784 ms | 1073 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 173 ms | 317 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2167 ms | 2650 ms | 5000 ms |
| The map of 1,000 beds | 30 | 3 | 92 ms | 110 ms | 1000 ms |
| Everyone who waits for a bed | 30 | 3 | 28 ms | 45 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 34 ms | 65 ms | 5000 ms |
| How full each ward will be | 5 | 1 | 62 ms | 69 ms | 3000 ms |
| One stay | 50 | 5 | 49 ms | 60 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 34 ms | 65 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 614 ms | 689 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 290 ms | 370 ms | 2000 ms |
| The emergency board | 30 | 3 | 49 ms | 70 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 47 ms | 75 ms | 700 ms |
| One bill | 50 | 5 | 26 ms | 58 ms | 300 ms |

- Backup of everything: 7.4 s
- Restore of everything: 95.2 s

Every query in `api/test/queries.ts` used its own index at this size.
