# Speed with 100,000 children

Written by `scripts/production.mjs`. Do not edit.

The clinic held 100,000 children, 300,000 visits, 294,000 vaccine doses and 300,000 log lines.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a child | 300 | 10 | 135 ms | 244 ms | 300 ms |
| Book a visit | 200 | 5 | 188 ms | 251 ms | 500 ms |
| Open a child’s file | 100 | 5 | 55 ms | 81 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 128 ms | 435 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 190 ms | 401 ms | 1500 ms |
| Late vaccines | 5 | 1 | 815 ms | 1021 ms | 3000 ms |

- Backup of everything: 8.3 s
- Restore of everything: 98.6 s

Every query in `api/test/queries.ts` used its own index at this size.
