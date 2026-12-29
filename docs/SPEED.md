# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 98 ms | 170 ms | 300 ms |
| Book a visit | 200 | 5 | 128 ms | 162 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 48 ms | 67 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 131 ms | 169 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 323 ms | 403 ms | 1500 ms |
| Late vaccines | 5 | 1 | 901 ms | 1040 ms | 3000 ms |
| The turns of today | 20 | 2 | 14 ms | 422 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 186 ms | 237 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 73 ms | 105 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 85 ms | 206 ms | 500 ms |
| How good the predictions were | 3 | 1 | 9 ms | 1589 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 843 ms | 891 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 131 ms | 160 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2948 ms | 3079 ms | 5000 ms |
| The map of 1,000 beds | 30 | 3 | 132 ms | 165 ms | 1000 ms |
| Everyone who waits for a bed | 30 | 3 | 43 ms | 55 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 57 ms | 96 ms | 5000 ms |
| How full each ward will be | 5 | 1 | 69 ms | 98 ms | 3000 ms |
| One stay | 50 | 5 | 52 ms | 70 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 47 ms | 88 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 803 ms | 818 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 363 ms | 387 ms | 2000 ms |
| The emergency board | 30 | 3 | 55 ms | 72 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 55 ms | 104 ms | 700 ms |
| One bill | 50 | 5 | 32 ms | 43 ms | 300 ms |

- Backup of everything: 9.8 s
- Restore of everything: 122.0 s

Every query in `api/test/queries.ts` used its own index at this size.
