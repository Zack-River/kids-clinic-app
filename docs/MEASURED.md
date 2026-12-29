# What the methods achieve

Written by `api/test/measure.ts`. Do not edit. Run it again with the command in [ENGINE.md](ENGINE.md).

**Every clinic, patient and visit here is invented.** The numbers show that the methods work when a clinic behaves as assumed. They do not show how accurate they would be in a real clinic. The dashboard measures that from the clinic's own visits.

## Turn times

For each arrival: the minutes between the predicted and the real call. Lower is better. The last rule is the best a person could do in their head. The range promises that eight of ten real times fall inside it.

| Clinic | Arrivals | This engine | Booked length × patients ahead | Average length, less what the present visit has taken | Inside the range | Width of the range |
| --- | --- | --- | --- | --- | --- | --- |
| Usual: visits of 17 and 9 minutes, booked as 15 | 1058 | 4.6 | 7.5 | 5.7 | 89% | 14 min |
| Slow: visits of 24 and 14 minutes, booked as 15 | 1082 | 11.3 | 15.9 | 12.9 | 85% | 35 min |
| Unsteady: lengths vary twice as much, 25% missed | 913 | 7.7 | 9.0 | 8.5 | 90% | 23 min |
| Exact: every visit takes the booked 15 minutes | 954 | 0.6 | 5.8 | 0.6 | 96% | 1 min |

## Missed visits

20 clinics of each kind learn from 1,000 visits and are tried on the next 500. The number is the mean squared error of the chance. Nobody can do better than the last error column, which knows the truth.

| Clinic | This engine | Plain average | Knowing the truth | Share of the possible gain | Learned pattern was used |
| --- | --- | --- | --- | --- | --- |
| One family in four often misses | 0.1075 | 0.1115 | 0.0937 | 23% | 11 of 20 |
| Visits booked long before are missed more | 0.1307 | 0.1336 | 0.1293 | 67% | 14 of 20 |
| No pattern: every visit has the same chance | 0.1071 | 0.1071 | 0.1070 | nothing to find | 2 of 20 |

## A new plan when the doctor is late

150 real days of each kind. After 90 minutes the plan may change once. Then the day goes on with the visits as they really were, which no plan could know. Waiting is in minutes, for all families together.

| Day | Waiting, no change | Waiting, everyone moved by the delay | Waiting, this engine | Minutes past closing (none / everyone / engine) | Calls to families (everyone / engine) | Days made worse by the engine |
| --- | --- | --- | --- | --- | --- | --- |
| Usual clinic, on time | 210 | 187 | 166 | 1 / 1 / 2 | 3.8 / 2.6 | 1% |
| Usual clinic, starts 30 minutes late | 367 | 268 | 215 | 2 / 2 / 4 | 7.1 / 6.5 | 2% |
| Usual clinic, starts 60 minutes late | 751 | 450 | 433 | 7 / 10 / 9 | 8.9 / 8.6 | 1% |
| Slow clinic, on time | 890 | 754 | 537 | 45 / 45 / 50 | 6.5 / 8.9 | 0% |
| Slow clinic, starts 30 minutes late | 1255 | 983 | 832 | 70 / 71 / 73 | 8.6 / 9.0 | 1% |

## Vaccine catch-up

200 invented patients of each kind, with an invented card of 7 vaccines, 3 of them live. The plain plan gives every dose on the first day it is allowed. A visit saved is worth 21 days of waiting, shared by its doses.

| Patient | Doses left | Visits, plain plan | Visits, this planner | Extra days for each dose | Proven to be the best | Slowest |
| --- | --- | --- | --- | --- | --- | --- |
| On time, one dose forgotten | 4.0 | 2.9 | 2.5 | 0.8 | 100% | 1 ms |
| Several doses missing | 9.8 | 5.0 | 4.6 | 0.4 | 100% | 1 ms |
| Almost nothing given | 16.3 | 6.2 | 5.9 | 0.2 | 100% | 2 ms |

## Growth

How often a patient gets a warning, among 2,000 invented patients with 6 measurements each. The simple rule compares only the first and the last measurement.

| Patient | This engine | First against last |
| --- | --- | --- |
| Steady | 0.2% | 0.3% |
| Steady, with one wrong number | 5.1% | 35.6% |
| Falls half a curve in 9 months | 4.5% | 6.7% |
| Falls one and a half curves | 95.3% | 93.9% |
| Falls two curves | 99.9% | 100.0% |
| Falls two curves, with one wrong number | 96.4% | 91.1% |

## Illness

How often a week gets a warning, over 2,000 weeks with 8 illnesses. The simple rule warns when an illness is seen twice as often as usual.

| Week | This engine | Twice the usual |
| --- | --- | --- |
| Nothing changed (a warning is false) | 2.5% | 51.4% |
| One illness is 2 times as common | 12.4% | 50.1% |
| One illness is 3 times as common | 44.5% | 87.3% |
| One illness is 4 times as common | 77.7% | 98.0% |

## Vaccine stock

400 invented fridges and the 60 days after the order. The simple rule orders for the average.

| Order | Ran short | Doses ordered |
| --- | --- | --- |
| This engine, made to run short 5 times in 100 | 2.8% | 11.4 |
| For the average | 24.0% | 9.5 |

## Beds for everyone who waits

150 mornings with as many patients as free beds. Rooms for men, for women and for whoever comes first are mixed, so not everyone can fit. By hand means the most urgent first, each into the first bed that fits. The slowest answer took 5 ms.

| Way | Got a bed | Urgent patients who got a bed | Got a bed in their own ward |
| --- | --- | --- | --- |
| This engine | 92.5% | 97.4% | 74.8% |
| By hand | 88.4% | 96.7% | 71.9% |

## How full a ward will be

400 weeks of each kind, forecast one to seven days ahead. The error is counted in beds. The range promises eight of ten days.

| Ward | Error of this engine | Error of “as many as today” | Inside the range |
| --- | --- | --- | --- |
| Medical ward, about 4 days | 3.4 | 3.3 | 82% |
| Short stays, about 2 days | 2.7 | 5.4 | 84% |
| A few very long stays | 2.7 | 3.5 | 85% |

## The plan of the theatres

Four theatres over five days, six surgeons, and one machine that a quarter of the surgeries need. The number is the days late in all, where a day counts five times for an urgent patient. 12 lists of each kind.

| List | This planner | By the wanted day | In the order asked | Without a place (planner / by day / in order) | Slowest |
| --- | --- | --- | --- | --- | --- |
| Room to spare: 30 requests | 0.5 | 0.7 | 19.1 | 0.0 / 0.0 / 0.0 | 1.0 s |
| Busy: 45 requests | 4.3 | 7.8 | 61.8 | 0.0 / 0.1 / 0.1 | 0.8 s |
| More than fits: 60 requests | 27.9 | 36.8 | 142.1 | 1.3 / 3.8 / 3.6 | 1.0 s |

## How long a surgery takes

Six procedures and five surgeons, each with a pace of their own, all booked as 60 minutes. The error for the next 2,000 surgeries.

| Past surgeries | This engine | As booked | Knowing the truth |
| --- | --- | --- | --- |
| 20 | 13.0 min | 16.0 min | 9.7 min |
| 100 | 10.2 min | 15.5 min | 9.5 min |
| 600 | 9.5 min | 15.2 min | 9.3 min |

## The order in the emergency department

200 days of 16 hours with two doctors who are almost always busy. How many were seen within the limit of their level (10, 30, 60 and 120 minutes), and how long the last of the least urgent waited.

| Order | Level 2 in time | Level 3 in time | Levels 4 and 5 in time | Level 5: 95% within |
| --- | --- | --- | --- | --- |
| This engine | 87% | 72% | 77% | 233 min |
| The most urgent level first, always | 87% | 97% | 79% | 419 min |
| In the order they came | 33% | 59% | 85% | 112 min |

