# How the clinic thinks ahead

Three things the app works out by itself: how today will go, how a child catches up on vaccines, and what
deserves a look. All of it runs inside the API in plain TypeScript, with no outside service and no trained model file.

**None of it decides.** Staff call the families, and a doctor judges every medical sign.

The results are in [MEASURED.md](MEASURED.md). They come from invented clinics: they show that the methods work
when a clinic behaves as assumed, not how accurate they are in a real one. The owner's **Predictions** page measures
that from the clinic's own visits.

```mermaid
flowchart LR
  past[Finished visits] --> lengths[How long visits take]
  past --> arrivals[How early or late families come]
  past --> missed[Who may not come]
  lengths & arrivals & missed --> play[Plays the rest of today 1,000 times]
  now[Today's queue] --> play
  play --> turns[Expected turns]
  play --> plan[Better times when the doctor is late]
  play --> fits[Best times for one more child]
```

## Today's turns

**Question.** When will each child go in, and when does the doctor finish?

1. **Length of a visit.** A length is drawn from this doctor's past visits of the same type. With few of those, the draw
   comes more often from all of the doctor's visits, then the whole clinic, then the booked length. A group of `n` visits
   is used with the chance `n / (n + 8)`.
2. **The child inside now.** Only past visits longer than the time already spent can still be running, so only those count.
3. **Children not here yet.** They arrive as early or late as families did before. The longer one is late, the less likely they come at all.
4. **The rest of the day is played 1,000 times.** The page shows the times between which eight of ten days fall.

Code: [`lengths.ts`](../api/src/day/lengths.ts), [`simulate.ts`](../api/src/day/simulate.ts).

## Who may not come

A logistic regression learns from the child's own past, how long ahead the visit was booked, who booked it, its type and
the hour. It trains on the older three quarters of the visits and is tried on the newest quarter. It is used only if it
beats the plain average there by more than 1.3 standard errors, and otherwise the average stays.
It needs at least 120 visits, 12 of them missed.

The chance shapes the simulation, and reception sees **May not come** beside a visit from 20% up. The app never refuses
a booking because of it. A wrong guess about a family is possible, so it is a reason to call, not to give their place away.

Code: [`missed.ts`](../api/src/day/missed.ts).

## A better plan when the doctor is late

**Question.** Which families still at home should come later, so that everyone waits less?

The search starts from the present times and keeps each change that lowers the cost, until none does. The cost, in minutes:

| Part | Weight |
| --- | --- |
| Waiting, all families together | 1 for each minute |
| The doctor without a child | 0.5 for each minute |
| Work past closing time | 1.5 for each minute |
| One more family to call | 4 |
| A later time than the family was told | 0.05 for each minute |

- A family hears of a new time at least 45 minutes before the old one, and never moves by more than 90 minutes.
- Nobody moves earlier than their first time, two times never overlap, and no new time passes closing.
- All plans meet the same simulated days, so they differ only by the plan and not by luck.
- The winner is judged again on 1,000 **new** days, because the days it was chosen on flatter it. A plan that saves less than 10 minutes or 10% is not shown.
- The new times are saved together or not at all.

The same simulation ranks free times for one more child, by that child's wait, the waiting added for others, and the
chance that the doctor stays late.

Code: [`replan.ts`](../api/src/day/replan.ts).

## Vaccine catch-up

**Question.** In how few visits can a child get every missing dose, without waiting too long?

Each visit costs 21, and each day a dose waits past its date costs 1. The planner finds the lowest total. It keeps the
least age, the gap between doses, closed days, and the rule for live vaccines: on one day, or 28 days apart.

It is an exact search (branch and bound), kept small by three facts:

- A visit that is not on the first possible day of one of its doses can move earlier without harm, so only those days are tried.
- Only a live vaccine can gain by waiting, because it closes the next four weeks for other live ones. So a visit gives all live vaccines that are ready, or none.
- Two paths that leave the same choices open are searched once.

The tests compare it with a program that tries every way, on 200 small random cases. The cost was the same each time.
It then sets aside the batch that expires first and is still good on each day, and says why each day was chosen.

**The schedule and the rule for live vaccines are dummy content until a doctor approves them.**

Code: [`catch-up.ts`](../api/src/vaccines/catch-up.ts).

## Early warnings

| Warning | Method | Limit |
| --- | --- | --- |
| A child leaves their own growth curve | The median of the slopes between every two measurements (Theil–Sen), so one wrong number cannot make it or hide it | At least 3 measurements over 60 days, a change of 0.67 z (one curve), and more than measuring errors explain |
| An illness is on the rise | This week against the eight before, by the number of visits. The usual rate is itself uncertain, so the count follows a negative binomial | Stricter as more illnesses are tested (Benjamini–Hochberg, 5%), and at least 4 cases |
| The fridge will not be enough | The next 60 days are played 400 times. Each child due comes with the clinic's usual chance, and the batch that expires first is used | Orders enough for 95 of 100 periods, and lists what will expire unused |

Code: [`api/src/warnings`](../api/src/warnings).

## Where it is weak

- **A small rise in an illness is mostly missed.** At twice the usual number it warns 12% of the time, at four times 78%. That is the price of few false warnings: 2.5% of steady weeks, against 51% for "twice the usual".
- **New plans often close a little later,** 1 to 5 minutes more on average than changing nothing.
- **In 1 or 2 days of 100, a new plan made families wait longer** than no change would have.
- **Missed visits are hard to predict.** The model reached 23% and 67% of the possible gain in two clinics that had a pattern, and nothing where there was none.
- **Unsteady visit lengths give wide ranges,** about 23 minutes.
- **About one call in ten comes outside its range.** Families are asked to be there before the first of the two times, and some calls come even earlier.
- **A new clinic has no past,** so for the first weeks it mostly uses the booked lengths.
- Illnesses are matched by their ICD code, or else by the written name. Without a code, two names for one illness count apart.

## Measure it again

Takes about 15 seconds and touches no data.

```sh
docker compose run --rm --no-deps -T api node --import tsx test/measure.ts > docs/MEASURED.md
```
