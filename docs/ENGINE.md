# How the clinic thinks ahead

What the app works out by itself: how today will go, how a child catches up on vaccines, what deserves a look, and in a
hospital who gets which bed, how full a ward will be, and when each surgery takes place. All of it runs inside the API in plain TypeScript, with no outside service and no trained model file.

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

## Beds for everyone who waits

**Question.** Who gets which bed, when many wait at once?

All waiting patients and all free beds are paired together at the lowest total cost, by the Hungarian method. Taking the
first good bed for each person can leave the last one with none, although a swap would have served everyone.

- Leaving someone without a bed costs more than any detour, and most for the urgent and the late.
- Another ward costs 12, a better room than asked 8, and opening an empty shared room 0.5. Less care than needed is never offered.
- Men and women do not share a room, except young children and in intensive care. When the cheapest answer mixes an empty room, both ways of settling it are tried (branch and bound, 64 tries at most).

The tests compare it with a program that tries every way. Code: [`assign.ts`](../api/src/beds/assign.ts).

## How full a ward will be

Each patient inside may still be there in some days, with a chance taken from past stays that lasted at least as long.
Those separate chances are added up exactly (a Poisson binomial), then planned and unplanned arrivals. The page shows the
range for eight of ten days, and the chance that the ward runs out of beds.

Code: [`occupancy.ts`](../api/src/beds/occupancy.ts).

## Major diseases, from bed to bed

**Questions.** Who may have caught it? Is a room itself part of the problem?

**Who was exposed.** The patient is followed through every bed, from the first contagious moment. Two kinds of people are found:
those who lay in the same room at the same time, with the hours they shared, and the next person in each bed, while the
germ may still be on it. A pooled study of seven found about twice the odds of catching a germ after a patient who carried it
([Mitchell 2015](https://pubmed.ncbi.nlm.nih.gov/26365827/)). Other studies found less, or nothing.

**Where cases gather.** Each room is expected to have its share of the ward's cases, by the nights that patients spent in it.
A room is named when chance alone would rarely give it so many (binomial), stricter as more rooms are tested
(Benjamini–Hochberg, 5%), and never below 3 cases.

- Only cases found late enough to have been caught here count: two days after coming in, or more for a disease that takes longer to show, such as 10 days for chickenpox.
- Rooms are compared inside their own ward, and isolation rooms are left out, since the sick are sent there.
- In 1,000 invented wards of 12 equal rooms and 20 cases, 1% had a false name. A room with eight times the risk was named in 81%, and one with four times in 26%.

**The starting list** is a start, not advice. Each place checks it with its infection control team, and changes it under Set up.

| Disease | Watch contacts | From |
| --- | --- | --- |
| Measles, chickenpox | 21 days | The longest usual time to fall ill, [CDC](https://www.cdc.gov/infection-control/media/pdfs/Guideline-IC-HCP-H.pdf) |
| Influenza | 4 days | [CDC](https://www.cdc.gov/infection-control/hcp/healthcare-personnel-epidemiology-control/viral-respiratory-infections.html) |
| Norovirus | 2 days | [CDC](https://www.cdc.gov/infection-control/media/pdfs/Guideline-Isolation-H.pdf) |
| COVID-19 | 7 days | Our choice, above the 2 to 5.6 days that CDC gives |
| Tuberculosis, C. difficile, MRSA, Acinetobacter | 28 to 70 days | Our choice, with no single official figure behind it |

The days on a bed follow a review of germs on dry surfaces ([Kramer 2006](https://pmc.ncbi.nlm.nih.gov/articles/PMC1564025/)): months for
C. difficile, MRSA and Acinetobacter, about two for stomach viruses, a few days for viruses of the airways. The exact numbers are our choice, and
full disinfection ends them early.

Code: [`outbreak.ts`](../api/src/ward/outbreak.ts), [`disease.service.ts`](../api/src/ward/disease.service.ts).

## The plan of the theatres

**Question.** Which surgery goes where and when, so that the fewest wait past their day?

1. **Real lengths are learned.** Each procedure leans on the hospital's average until it has a past of its own, and each surgeon leans on the procedure. The plan books enough time for seven of ten.
2. **A builder places surgeries one after another.** It keeps every rule: opening hours, cleaning, the surgeon and team, the patient, and the number of machines. It also leaves room for a day to run over.
3. **A search changes the order** (simulated annealing, up to 2,000 plans), because one long surgery early can push three others past their day. A day late grows worse the longer it lasts, and weighs more for the urgent.
4. **First come, first served is always computed too.** The page shows both, and the plan is never worse by this cost.

Code: [`plan.ts`](../api/src/surgery/plan.ts), [`durations.ts`](../api/src/surgery/durations.ts).

## The order in the emergency department

Levels 1 and 2 always go first. Everyone else is ordered by the share of their level's limit that they have already waited,
so a small complaint is not passed by for ever. Someone nobody has looked at yet counts as level 3.

Code: `rank` in [`emergency.service.ts`](../api/src/emergency/emergency.service.ts).

## Where it is weak

- **A small rise in an illness is mostly missed.** At twice the usual number it warns 12% of the time, at four times 78%. That is the price of few false warnings: 2.5% of steady weeks, against 51% for "twice the usual".
- **New plans often close a little later,** 1 to 5 minutes more on average than changing nothing.
- **In 1 or 2 days of 100, a new plan made families wait longer** than no change would have.
- **Missed visits are hard to predict.** The model reached 23% and 67% of the possible gain in two clinics that had a pattern, and nothing where there was none.
- **Unsteady visit lengths give wide ranges,** about 23 minutes.
- **About one call in ten comes outside its range.** Families are asked to be there before the first of the two times, and some calls come even earlier.
- **In a steady ward, the forecast of beds is no better than "as many as today",** 3.4 beds off against 3.3. It gains where stays are short or uneven. Its use is the range and the chance of running out.
- **The emergency order is a trade.** Against "the most urgent level first, always", the last of the least urgent waited 233 minutes instead of 419, but fewer of level 3 were seen within their hour: 72% instead of 97%. Level 2 was the same.
- **One plan looks at 80 patients who wait for a bed, or 200 surgeries, at once,** the most urgent first. The rest come in the next plan.
- **A room that is a little worse is not named.** The list of rooms needs several cases before it speaks. It says where to look, not why.
- **Exposure is only what beds can show.** Staff, corridors, visitors and shared equipment are not followed.
- **The surgery planner knows only what is entered.** It cannot see a missing instrument or a patient who has eaten. A person confirms every plan.
- **A new clinic has no past,** so for the first weeks it mostly uses the booked lengths.
- Illnesses are matched by their ICD code, or else by the written name. Without a code, two names for one illness count apart.

## Measure it again

Takes about 40 seconds and touches no data.

```sh
docker compose run --rm --no-deps -T api node --import tsx test/measure.ts > docs/MEASURED.md
```
