# Questions for later

Collected while building. Nothing here stopped the work: each line says what was done meanwhile.

| No. | Question | Done meanwhile |
| --- | --- | --- |
| 1 | Where should the app run, if it goes online? It needs Docker, MySQL and Redis | Production setup is ready to run anywhere |
| 2 | Which company sends real SMS or WhatsApp messages? | Messages are prepared and shown, and nothing is sent |
| 3 | Which service should receive error alerts? | A health page, and an optional alert address |
| 4 | Where should files go when the server grows: the same disk or a file storage service? | They stay on the server's disk, in a private folder |
| 5 | Where should a second copy of the backups go, away from the server? | They are encrypted and kept on the server only |
| 6 | May reception give money back, or should a manager do it? | The owner decides with a switch in the settings. It starts on, and each refund is in the change log |
| 7 | Update Prisma to version 8? It removes the one known package fault, which never reaches a clinic | Version 7 stays, see [PACKAGES.md](PACKAGES.md) |
| 8 | Should the entrance open a real door or turnstile? That needs a device to be chosen | A tablet screen checks families in, and reception sees who needs help |
| 9 | May families take a turn without a booking by themselves? | Yes, until the doctor's day is likely to be full. The owner can switch it off |
| 10 | Should laboratory machines and X-ray archives send results by themselves? Each needs its own standard (HL7, DICOM) and a device to test with | Staff type the result, and critical ones are marked at once |
| 11 | Should claims go to insurers online? Each insurer has its own system | The claim's state is kept by hand: sent, paid or refused |
| 12 | One hospital, or several branches in one app? | One place for each copy of the app |

## Medical content

- **Growth charts.** The app uses the CDC 2000 tables, which are free to reuse with a source line. CDC itself recommends the WHO charts under two years of age, but WHO's terms need checking before its tables are copied in. Do you want WHO charts for babies?
- **Vaccine schedule.** The dummy schedule comes from a published paper, and must be confirmed by a doctor against the current Ministry of Health one. It has no upper age, so the late list leaves out children over six unless asked.
- **Live vaccines.** The planner keeps two live vaccines on one day or 28 days apart, and the dummy data marks BCG and MMR as live. A doctor must confirm the rule and the list, and whether oral polio counts.
- **Early warnings.** Is a change of one growth curve within 400 days the right moment to ask a doctor to look?
- **Medicines that do not go together.** The dummy pairs only show how it works. Which reference will the clinic's doctor use for the real list?
- **Dose rules.** The dummy limits are round numbers, not medical advice. Which reference will the clinic's doctor use to enter and approve the real ones?
- **A voided vaccine dose goes back to stock.** If the vial was opened, the nurse records it as wasted. Is that the clinic's habit too?
- **Consent wording.** A lawyer should read it before real families sign.
- **Two-step sign-in.** It is offered to everyone. Should it be required for owners and doctors?
- **Early-warning score.** The ward uses the published NEWS2 table for adults. Does the hospital use it, and which score should children get?
- **Emergency levels.** Five levels with limits of 0, 10, 30, 60 and 120 minutes. The advice from the signs is a simple rule, and a nurse decides. Which triage system should a doctor approve?
- **Surgery checklist.** It follows the three steps of the WHO list. Which lines does the hospital add?
- **Laboratory limits.** The dummy ones are examples. Each laboratory must enter its own, by age and sex where they differ.
- **Adult consent.** Adults speak for themselves with their own wording, which a lawyer should read too.
