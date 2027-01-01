# Speed with 120,000 patients and 1,000 beds

Written by `scripts/production.mjs`. Do not edit.

The clinic held 120,000 patients, 330,000 visits, 294,000 vaccine doses and 300,000 log lines,
and a hospital of about 1,000 beds and 50 theatres with four months of stays, surgeries and emergencies.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a patient | 300 | 10 | 74 ms | 133 ms | 300 ms |
| Book a visit | 200 | 5 | 104 ms | 120 ms | 500 ms |
| Open a patient’s file | 100 | 5 | 31 ms | 42 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 110 ms | 133 ms | 700 ms |
| The owner’s dashboard | 5 | 1 | 65 ms | 83 ms | 1500 ms |
| The owner’s dashboard, kept | 15 | 3 | 10 ms | 12 ms | 150 ms |
| Late vaccines | 5 | 1 | 650 ms | 822 ms | 3000 ms |
| Late vaccines, kept | 15 | 3 | 10 ms | 11 ms | 150 ms |
| The turns of today | 20 | 2 | 7 ms | 171 ms | 700 ms |
| The best times for one more patient | 5 | 1 | 143 ms | 222 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 11 ms | 12 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 70 ms | 166 ms | 500 ms |
| How good the predictions were | 3 | 1 | 7 ms | 1473 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 651 ms | 718 ms | 3000 ms |
| Warnings about growth, kept | 15 | 3 | 12 ms | 14 ms | 150 ms |
| Warnings about illness | 5 | 1 | 101 ms | 105 ms | 1000 ms |
| Warnings about illness, kept | 15 | 3 | 11 ms | 13 ms | 150 ms |
| The coming need for vaccines | 5 | 1 | 2043 ms | 2300 ms | 5000 ms |
| The coming need for vaccines, kept | 15 | 3 | 18 ms | 22 ms | 150 ms |
| The map of 1,000 beds | 5 | 1 | 60 ms | 62 ms | 1000 ms |
| The map of 1,000 beds, kept | 15 | 3 | 36 ms | 53 ms | 150 ms |
| The marks on 1,000 beds | 5 | 1 | 44 ms | 62 ms | 1500 ms |
| The marks on 1,000 beds, kept | 15 | 3 | 10 ms | 11 ms | 150 ms |
| Everyone who waits for a bed | 30 | 3 | 28 ms | 31 ms | 700 ms |
| The best beds for all who wait | 5 | 1 | 51 ms | 79 ms | 5000 ms |
| Major diseases of the last months | 5 | 1 | 69 ms | 73 ms | 1000 ms |
| Major diseases of the last months, kept | 15 | 3 | 24 ms | 31 ms | 150 ms |
| How full each ward will be | 5 | 1 | 62 ms | 78 ms | 3000 ms |
| How full each ward will be, kept | 15 | 3 | 12 ms | 14 ms | 150 ms |
| One stay | 50 | 5 | 46 ms | 68 ms | 300 ms |
| A day in 50 theatres | 30 | 3 | 43 ms | 49 ms | 700 ms |
| A plan for all surgeries that wait | 3 | 1 | 569 ms | 869 ms | 10000 ms |
| How the theatres were used | 5 | 1 | 257 ms | 279 ms | 2000 ms |
| How the theatres were used, kept | 15 | 3 | 11 ms | 14 ms | 150 ms |
| The emergency board | 30 | 3 | 73 ms | 90 ms | 700 ms |
| The work of the laboratory | 30 | 3 | 40 ms | 52 ms | 700 ms |
| One bill | 50 | 5 | 20 ms | 37 ms | 300 ms |

- Backup of everything: 6.7 s
- Restore of everything: 88.9 s

Every query in `api/test/queries.ts` used its own index at this size.
