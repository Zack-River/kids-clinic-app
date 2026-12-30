# Plan

Phases 0 to 16, built in order. A phase is finished only when `scripts/phase.mjs` passes for it:
every test case below, up to and including that phase, must have a passing automated test.
The latest result is in [TESTS.md](TESTS.md).

How each phase runs:

1. Write its part of the database, with the indexes its frequent queries need.
2. Build the feature.
3. Write its test cases, then add its step to the integration story (`api/test/story.spec.ts`).
4. Run the whole suite, earlier phases included. Fix everything before going on.
5. Commit, and note any open question in [QUESTIONS.md](QUESTIONS.md).

| Phase | Goal | Features from the list |
| --- | --- | --- |
| 0 | Fastify foundation and indexes | 44, 47 |
| 1 | Sign-in, staff, settings, change log | 2, 37, 38, 39, 41, 42 |
| 2 | Families, consent, files, allergies | 7, 9, 11, 12, 31 |
| 3 | Booking, live queue, measurements | 13, 14, 15, 16, 17, 22 |
| 4 | Medical notes and safe prescribing | 21, 24, 25, 26, 27, 28, 29, 30, 36 |
| 5 | Vaccines, stock, growth | 18, 19, 20, 23 |
| 6 | Money and reports | 32, 33, 34, 35 |
| 7 | Reminders, parent portal, dummy data | 3, 6, 8, 10 |
| 8 | All screens, English and Arabic | 4, 5, 45 |
| 9 | Production, backup, speed | 1, 40, 43, 46 |
| 10 | Predictions, replanning, catch-up plans, early warnings | New |
| 11 | Check-in at the entrance, and a private page that follows each turn | New |
| 12 | One app for any clinic: parts on or off, own questions, positions, services | New |
| 13 | Wards, beds, stays and care on the ward | New |
| 14 | Theatres, surgeries, safety checklist, surgery planner | New |
| 15 | Emergency, laboratory and imaging, bills and insurers | New |
| 16 | Hospital screens, and speed with a thousand beds | New |

## Phase 0: foundation

- P0-01 The API runs on Fastify
- P0-02 The health page reports the database and Redis, and fails when one is away
- P0-03 Every rule in the database accepts a good row and refuses a bad one
- P0-04 Wrong input is answered with the name of each wrong field
- P0-05 An unknown address gets the same error shape as every other error
- P0-06 An unexpected error hides its details from the caller
- P0-07 Every answer carries security headers
- P0-08 The documentation page lists every endpoint
- P0-09 Each frequent query uses an index
- P0-10 The schema file and the migrations agree
- P0-11 Clinic hours are right in summer and winter time
- P0-12 A write that meets a deadlock is tried again

## Phase 1: sign-in and staff

- P1-01 Staff sign in, stay signed in and sign out
- P1-02 A wrong password and an unknown name get the same answer
- P1-03 Five wrong tries lock the name
- P1-04 New staff must change their password before anything else
- P1-05 A password change ends every other session
- P1-06 Closing an account ends its access at once
- P1-07 Two-step codes are asked for, work once and follow the standard
- P1-08 A manager cannot create or change an owner
- P1-09 The last owner cannot be removed
- P1-10 The change log keeps old and new values, and never a secret
- P1-11 Every endpoint says who may use it
- P1-12 A write sent from another website is refused
- P1-13 A session ends after 30 idle minutes
- P1-14 Clinic settings are saved and shown
- P1-15 There is no way in without a password, and no feature is turned off
- P1-16 The owner signs a person out on every device

## Phase 2: families

- P2-01 A child and guardian are registered in one step
- P2-02 One guardian has several children, and one child several guardians
- P2-03 The primary guardian must be one of the child's guardians
- P2-04 Registering the same child again gives a warning first
- P2-05 Search finds Arabic spelling variants, any phone format and the file number
- P2-06 Saving over someone else's newer change is refused
- P2-07 A file is archived and restored, never deleted
- P2-08 Consent is recorded and withdrawn, only by a guardian allowed to consent
- P2-09 Only real PDF, JPEG and PNG files within the size limit are stored
- P2-10 Reception cannot open or list medical files
- P2-11 Opening a child's file or a document is logged
- P2-12 Allergies are added, ended with a reason, or marked none known
- P2-13 Each role changes only what it may

## Phase 3: visits

- P3-01 Free times follow the doctor's hours, time off and bookings
- P3-02 Twelve bookings for one time at once: exactly one is accepted
- P3-03 A child cannot be in two visits at once
- P3-04 Booking in the past or outside working hours is refused, but a walk-in is taken
- P3-05 A visit moves only through its allowed steps
- P3-06 Queue numbers follow arrival and never repeat in a day
- P3-07 Cancelling needs a reason, and a visit is missed only after its start
- P3-08 The nurse records measurements, and impossible values are refused
- P3-09 The waiting-room screen updates by itself and shows no names
- P3-10 The waiting time is measured
- P3-11 Moving a visit keeps every booking rule
- P3-12 Overlapping working hours are refused
- P3-13 One step closes the clinic for every doctor

## Phase 4: medical notes and prescribing

- P4-01 A signed note is closed, and later notes are added under it
- P4-02 Only practitioners read or write medical notes
- P4-03 A visit has several diagnoses, one of them main
- P4-04 Every dose in the unsafe set is caught, and every safe one passes
- P4-05 Going past a dose warning needs a written reason, and is logged
- P4-06 A medicine on the child's allergy list is stopped, by ingredient and by family
- P4-07 Nothing is prescribed until allergies are reviewed
- P4-08 The same ingredient in two medicines is added together
- P4-09 A dose that cannot be checked says so
- P4-10 A template fills doses by weight, and is still checked
- P4-11 The QR page says valid or cancelled and shows no private details
- P4-12 A prescription is given out or cancelled, and kept
- P4-13 An antibiotic needs a reason, and each doctor sees only their own rate
- P4-14 A dose rule counts only after a doctor approves it
- P4-15 Two medicines that harm together are found, by ingredient and by family, and nothing is missed
- P4-16 A pair counts only after a doctor approves it, and the closest rule wins
- P4-17 What the patient already takes counts, from any doctor, also for days after it ends
- P4-18 The same ingredient from two prescriptions is one daily dose

## Phase 5: vaccines and growth

- P5-01 Due dates match a hand-checked list
- P5-02 A late dose moves the doses after it
- P5-03 Giving a dose takes it from stock
- P5-04 An expired or empty batch is refused, even for two nurses at once
- P5-05 A dose too early or too soon is refused
- P5-06 A dose given elsewhere is recorded without stock
- P5-07 A voided dose returns to stock and frees its number
- P5-08 The late list holds the right children
- P5-09 An unapproved schedule is ignored
- P5-10 Stock is received, wasted and counted, with its history
- P5-11 Percentiles match the published reference
- P5-12 Growth points are placed by age and sex
- P5-13 Low and expiring stock is listed

## Phase 6: money

- P6-01 Part payments add up to the fee and never pass it
- P6-02 The same payment sent twice is taken once
- P6-03 A refund is a new row, once, and the first receipt stays
- P6-04 A receipt has everything needed to print
- P6-05 Other income and costs are added, and removed only with a reason
- P6-06 Day and month totals match the rows
- P6-07 The Excel file opens in Arabic and cannot run formulas
- P6-08 Doctors and nurses see no money
- P6-09 The dashboard counts visits, missed visits, waiting and income
- P6-10 A paid visit cannot be cancelled before its refund
- P6-11 A period is compared with the same number of days before it, for the clinic and each doctor
- P6-12 The list of debts holds every finished visit not paid in full, and no other
- P6-13 The owner sees what each member of staff did, refunds included
- P6-14 Only the owner decides whether reception gives money back

## Phase 7: reminders and parents

- P7-01 A visit reminder is prepared only with consent
- P7-02 A vaccine reminder is prepared before its due date
- P7-03 The same reminder is never prepared twice
- P7-04 Withdrawn consent or a cancelled visit stops the message
- P7-05 Messages hold no medical detail
- P7-06 A failed message is tried again, then marked failed
- P7-07 A parent signs in with a code that expires, locks and works once
- P7-08 A parent sees their own children only
- P7-09 A parent requests a free time, and reception confirms or refuses
- P7-10 A parent gives and withdraws reminder consent
- P7-11 An unknown phone gets the same answer as a known one
- P7-12 The dummy data loads into an empty clinic, and replaces a full one only when told to
- P7-13 A parent cannot use any staff endpoint
- P7-14 No parent can ask for a visit while the clinic has booking closed
- P7-15 Old dummy data is built again for today, and never where someone real may be

## Phase 8: screens

Each case runs in a real browser, on a desktop size and a phone size.

- P8-01 One switch changes the words and the page direction
- P8-02 Each role signs in with its password, a parent with a code, and each sees only its own pages
- P8-03 The visit story runs from the parent's request to the owner's dashboard
- P8-04 The waiting-room screen changes without a refresh
- P8-05 A dose too high shows the warning and asks for a reason
- P8-06 Wrong fields are marked beside the field
- P8-07 An ended session returns to sign-in
- P8-08 No page scrolls sideways on a phone
- P8-09 No page has a serious accessibility fault
- P8-10 Every page has one heading, and the browser tab carries its name
- P8-11 Receipt, prescription and vaccine card print cleanly
- P8-12 The guided tour runs and can be skipped
- P8-13 Every page fits every size, from a small phone to a wide screen, in both languages
- P8-14 A waiting family plays both games by touch or keyboard, and is told when their turn comes
- P8-15 The owner compares periods, sees debts and staff, and closes booking or refunds
- P8-16 The guided tour makes room when a page is opened, and goes on where it stopped

## Phase 9: production

- P9-01 The production images start from nothing and run without root
- P9-02 A backup is encrypted, and restoring it gives the same data
- P9-03 The owner is warned when backups stop
- P9-04 Search and booking are measured with 100,000 children
- P9-05 Frequent queries still use their index at that size
- P9-06 A real clinic starts with one owner and no invented data
- P9-07 The GitHub test file runs the same checks
- P9-08 Known package faults are listed and none reaches production unexplained
- P9-09 Every answer kept in Redis names all the tables it is read from, and is read once
- P9-10 A saved change is seen by the next reader, and a change that was taken back is never kept
- P9-11 Many who ask at once cause one piece of work, and what Redis holds cannot be read
- P9-12 Without Redis every answer is still right

## Phase 10: a clinic that thinks ahead

The methods, and what they were measured against, are in [ENGINE.md](ENGINE.md).

- P10-01 The day is simulated correctly: with fixed lengths, every turn is exact
- P10-02 Predicted turns are closer than the booked lengths, and eight of ten real times fall inside their range
- P10-03 The longer a booked child does not come, the less the plan waits for them
- P10-04 The chance of a missed visit is learned only when that beats the average
- P10-05 A new plan keeps every rule, and is offered only when it also helps on days it was not chosen on
- P10-06 A plan is saved for all its families or none, and each new time is in the log
- P10-07 The best times for one more child come first, also beside a family that often misses
- P10-08 Staff, the waiting-room screen and each parent see the same turns, and a parent only their own
- P10-09 The vaccine plan costs the same as the best one found by trying every way
- P10-10 A plan respects ages, gaps, live vaccines, closed days and expiry dates, and says why each day was chosen
- P10-11 Two live vaccines are given on one day or four weeks apart, never between
- P10-12 A child whose growth leaves their own curve is found, and one wrong number is not enough
- P10-13 A rise in one illness is found, and a steady clinic is seldom warned
- P10-14 The coming need for each vaccine is forecast, with what to order and what will expire
- P10-15 Each role reaches only the predictions of its work
- P10-16 The screens for all of this work on a phone and a computer, in both languages

## Phase 11: the entrance

- P11-01 Only a device that a manager has opened is an entrance screen, it holds no staff session, and closing it works at once
- P11-02 A family is found only by phone and date of birth together, and guessing is stopped
- P11-03 A booked child gets one number, also when several press at once, and not hours before the time
- P11-04 A child without a booking gets a turn with a doctor who has room, and the owner can switch this off
- P11-05 The code on the screen works for a few minutes, and only for the parent's own children
- P11-06 The private page follows one turn without names, only today, and its address cannot be guessed
- P11-07 Reception sees a new family or a call for help until someone answers
- P11-08 The entrance screen and the private page work on a phone and a computer, in both languages

## Phase 12: one app for any clinic

- P12-01 A ready-made start turns the right parts on and adds what is missing, and a second time adds nothing twice
- P12-02 A part that is off refuses everyone, and a part with open work cannot be switched off
- P12-03 The clinic's own questions check each answer, and a department asks only its own
- P12-04 Reception never sees a medical question
- P12-05 A position gives exactly its own permissions, at once, and never medical or owner rights
- P12-06 A service sets the length and the price of a visit
- P12-07 An adult patient speaks for themselves, and a children's clinic keeps its age limit
- P12-08 A part that is off is gone for parents, reminders and warnings too
- P12-09 A place for everyone does not speak about a child
- P12-10 A service booked for an hour is planned as an hour

## Phase 13: beds

- P13-01 A stay runs from the request to the discharge, and the bed then waits for cleaning
- P13-02 Two people who press together never get the same bed, and nobody has two stays
- P13-03 A promised bed is kept, and the wrong room is refused
- P13-04 A plan for many patients is saved whole or not at all
- P13-05 The suggested beds cost the same as the best found by trying every way
- P13-06 Men and women never share a room by a suggestion, and nobody gets less care than needed
- P13-07 The forecast of a ward gives a range that eight of ten real days fall into
- P13-08 The early-warning score matches the published table at every edge
- P13-09 Each dose is due at its time, given once, and never too early
- P13-10 A ward medicine passes the same allergy and dose check as a prescription
- P13-11 Reception sees the place and the dates of a stay, and nothing medical
- P13-12 A bed under repair, broken or removed takes nobody, and a reserved one is not counted as free
- P13-13 A bed is marked when its patient is at risk or has late signs or a late medicine, and only for those who give care
- P13-14 The beds offered to a patient are exactly those that a move accepts
- P13-15 A bed remembers everyone who lay in it, the major diseases they had then, and what was done to it
- P13-16 Everyone who shared a room with a contagious patient, or took the bed next, is found through every move
- P13-17 A room with more cases than chance explains is named, and chance alone names almost none
- P13-18 Only a doctor records or takes back a major disease, and reception never sees one
- P13-19 A bed that may still carry a disease is refused without a clear yes, and the yes is in the change log
- P13-21 A forbidden pair stops an order on the ward until the other medicine is stopped
- P13-20 The best beds avoid that risk, full disinfection ends it, and reception does not learn which disease it is

## Phase 14: surgery

- P14-01 No patient enters a theatre or leaves it before the safety checklist allows it
- P14-02 A theatre, a person, a patient or a machine is never booked twice, also when two press together
- P14-03 Time in a theatre is not free for the clinic, and the other way round
- P14-04 The planner books nothing twice and leaves time to clean
- P14-05 The plan is never worse than first come, first served
- P14-06 The planner learns the real length of each procedure, and trusts few examples less
- P14-07 A plan is saved whole or not at all

## Phase 15: emergency, tests and bills

- P15-01 Someone unknown is cared for at once, named later, and sent to a ward in one step
- P15-02 The most urgent go first, and nobody is passed by for ever
- P15-03 A level below what the signs advise needs a reason
- P15-04 A test runs from the order to the doctor who reads it, and a corrected result is read again
- P15-05 A result is marked low, high or critical by the limits of the laboratory
- P15-06 A bill gathers beds, surgeries and tests, and charges nothing twice
- P15-07 Nights are counted by midnights, also when the clock changes
- P15-08 The insurer pays its part, up to its limit, and a refused claim returns to the patient
- P15-09 A bill is paid in pieces, never more than is owed, and refunded on the same bill
- P15-10 Each role reaches only its own part of the hospital

## Phase 16: the hospital's screens and its size

- P16-01 Every hospital page is accessible, has one heading and fits, for each role
- P16-02 Every hospital page fits every screen size, in both languages
- P16-03 Someone without papers is received in the emergency department and gets a level
- P16-04 A doctor takes them in, finds their file, and a critical result is shown at once
- P16-05 They get a suggested bed, and their signs are followed
- P16-06 A surgery gets its time, and the safety checklist keeps the door closed until it is done
- P16-07 They go home, the bed is cleaned, and the bill is paid
- P16-08 The owner adds a question, changes the colour, and switches off a part that is not used
- P16-09 A hospital of a thousand beds stays quick
- P16-10 The map shows rooms, a room shows its beds in the colour of their state, and a bed opens its patient
- P16-11 A patient who gets worse is marked on the room and the bed, and reception sees no mark
- P16-12 A patient is dragged to another bed with a mouse, a finger or the button, and nobody moves by accident
- P16-13 The timeline shows who is in each bed, who comes next, and where two stays clash
- P16-14 A doctor records a major disease, and the bed's history leads to everyone who was exposed
- P16-15 Symptoms are found in Arabic, Egyptian and English notes, and "no fever" is understood
- P16-16 Usual illnesses are named before any note was seen, and the app says when it does not know
- P16-17 Illnesses outside the list are learned from signed notes, and old seasons fade
- P16-18 The right illness comes far more often than by naming the most usual one, and the chances are honest
- P16-19 The thermometer counts before the words, and a sign of danger or a hot young baby stops the list
- P16-20 A bed that may carry a disease is marked, needs a clear yes, and is safe again once disinfected
- P16-21 The doctor asks what the symptoms may be and takes one answer, and nothing is written before that
- P16-22 The same information stands at the same height on every bed of a line, on each screen size and in both languages
- P16-23 A doctor sees which medicines harm together while writing, and may add a pair
- P16-24 No page asks the server for something it does not have
