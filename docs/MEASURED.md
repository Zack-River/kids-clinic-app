# What the methods achieve

Written by `api/test/measure.ts`. Do not edit. Run it again with the command in [ENGINE.md](ENGINE.md).

**Every clinic, child and visit here is invented.** The numbers show that the methods work when a clinic behaves as assumed. They do not show how accurate they would be in a real clinic. The dashboard measures that from the clinic's own visits.

## Turn times

For each arrival: the minutes between the predicted and the real call. Lower is better. The last rule is the best a person could do in their head. The range promises that eight of ten real times fall inside it.

| Clinic | Arrivals | This engine | Booked length × children ahead | Average length, less what the present visit has taken | Inside the range | Width of the range |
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

200 invented children of each kind, with an invented card of 7 vaccines, 3 of them live. The plain plan gives every dose on the first day it is allowed. A visit saved is worth 21 days of waiting, shared by its doses.

| Child | Doses left | Visits, plain plan | Visits, this planner | Extra days for each dose | Proven to be the best | Slowest |
| --- | --- | --- | --- | --- | --- | --- |
| On time, one dose forgotten | 4.0 | 2.9 | 2.5 | 0.8 | 100% | 1 ms |
| Several doses missing | 9.8 | 5.0 | 4.6 | 0.4 | 100% | 1 ms |
| Almost nothing given | 16.3 | 6.2 | 5.9 | 0.2 | 100% | 1 ms |

## Growth

How often a child gets a warning, among 2,000 invented children with 6 measurements each. The simple rule compares only the first and the last measurement.

| Child | This engine | First against last |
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

