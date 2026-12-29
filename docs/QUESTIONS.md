# Questions for later

Collected while building. Nothing here stopped the work: each line says what was done meanwhile.

| No. | Question | Done meanwhile |
| --- | --- | --- |
| 1 | Where should the live demo run? It needs Docker, MySQL and Redis | Production setup is ready to run anywhere |
| 2 | Which company sends real SMS or WhatsApp messages? | Messages are prepared and shown, and nothing is sent |
| 3 | Which service should receive error alerts? | A health page, and an optional alert address |
| 4 | Where should files go when the server grows: the same disk or a file storage service? | They stay on the server's disk, in a private folder |
| 5 | Where should a second copy of the backups go, away from the server? | They are encrypted and kept on the server only |
| 6 | May reception give money back, or should a manager do it? | Reception may, and each refund is in the change log |
| 7 | Should the code be public on GitHub, and under which licence? | Nothing was pushed, and there is no licence file |
| 8 | Update Prisma to version 8? It removes the one known package fault, which never reaches a clinic | Version 7 stays, see [PACKAGES.md](PACKAGES.md) |

## Medical content

- **Growth charts.** The app uses the CDC 2000 tables, which are free to reuse with a source line. CDC itself recommends the WHO charts under two years of age, but WHO's terms need checking before its tables are copied in. Do you want WHO charts for babies?
- **Vaccine schedule.** The demo schedule comes from a published paper, and must be confirmed by a doctor against the current Ministry of Health one. It has no upper age, so the late list leaves out children over six unless asked.
- **Dose rules.** The demo limits are round numbers, not medical advice. Which reference will your doctor use to enter and approve the real ones?
- **A voided vaccine dose goes back to stock.** If the vial was opened, the nurse records it as wasted. Is that the clinic's habit too?
- **Consent wording.** A lawyer should read it before real families sign.
- **Two-step sign-in.** It is offered to everyone. Should it be required for owners and doctors?

