# Speed with 100,000 children

Written by `scripts/production.mjs`. Do not edit.

The clinic held 100,000 children, 330,000 visits, 294,000 vaccine doses and 300,000 log lines.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a child | 300 | 10 | 81 ms | 137 ms | 300 ms |
| Book a visit | 200 | 5 | 154 ms | 182 ms | 500 ms |
| Open a child’s file | 100 | 5 | 51 ms | 64 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 105 ms | 235 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 309 ms | 411 ms | 1500 ms |
| Late vaccines | 5 | 1 | 833 ms | 1302 ms | 3000 ms |
| The turns of today | 20 | 2 | 8 ms | 239 ms | 700 ms |
| The best times for one more child | 5 | 1 | 157 ms | 282 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 12 ms | 14 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 97 ms | 208 ms | 500 ms |
| How good the predictions were | 3 | 1 | 9 ms | 1457 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 779 ms | 914 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 133 ms | 166 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2500 ms | 2732 ms | 5000 ms |

- Backup of everything: 8.1 s
- Restore of everything: 89.0 s

Every query in `api/test/queries.ts` used its own index at this size.
