# Speed with 100,000 children

Written by `scripts/production.mjs`. Do not edit.

The clinic held 100,000 children, 330,000 visits, 294,000 vaccine doses and 300,000 log lines.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a child | 300 | 10 | 86 ms | 175 ms | 300 ms |
| Book a visit | 200 | 5 | 148 ms | 208 ms | 500 ms |
| Open a child’s file | 100 | 5 | 51 ms | 77 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 118 ms | 178 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 330 ms | 534 ms | 1500 ms |
| Late vaccines | 5 | 1 | 717 ms | 961 ms | 3000 ms |
| The turns of today | 20 | 2 | 8 ms | 204 ms | 700 ms |
| The best times for one more child | 5 | 1 | 166 ms | 245 ms | 1500 ms |
| A better plan for the day | 5 | 1 | 12 ms | 13 ms | 1500 ms |
| A catch-up plan | 30 | 2 | 77 ms | 197 ms | 500 ms |
| How good the predictions were | 3 | 1 | 7 ms | 1395 ms | 5000 ms |
| Warnings about growth | 5 | 1 | 1124 ms | 1385 ms | 3000 ms |
| Warnings about illness | 5 | 1 | 136 ms | 173 ms | 1000 ms |
| The coming need for vaccines | 5 | 1 | 2411 ms | 2806 ms | 5000 ms |

- Backup of everything: 7.5 s
- Restore of everything: 88.2 s

Every query in `api/test/queries.ts` used its own index at this size.
