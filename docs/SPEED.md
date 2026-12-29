# Speed with 100,000 children

Written by `scripts/production.mjs`. Do not edit.

The clinic held 100,000 children, 300,000 visits, 294,000 vaccine doses and 300,000 log lines.
It ran from the production images, on one ordinary computer that also sent the requests.
Requests go through the web server, sign-in checks included.

| Action | Requests | At once | Half within | 95% within | Limit for 95% |
| --- | --- | --- | --- | --- | --- |
| Search for a child | 300 | 10 | 106 ms | 180 ms | 300 ms |
| Book a visit | 200 | 5 | 165 ms | 193 ms | 500 ms |
| Open a child’s file | 100 | 5 | 53 ms | 71 ms | 300 ms |
| A day of 600 visits | 30 | 3 | 113 ms | 284 ms | 700 ms |
| The owner’s dashboard | 20 | 2 | 349 ms | 618 ms | 1500 ms |
| Late vaccines | 5 | 1 | 783 ms | 1146 ms | 3000 ms |

- Backup of everything: 7.3 s
- Restore of everything: 88.6 s

Every query in `api/test/queries.ts` used its own index at this size.
