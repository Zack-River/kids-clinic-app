# Known faults in packages

`npm audit` runs in every phase 9 check. A fault that is not explained here fails the check.
None of these packages is inside the production images. The check looks for them there.

| Fault | Package | Comes with | Can it hurt a clinic? | What fixes it |
| --- | --- | --- | --- | --- |
| [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) | `effect` | The Prisma command line, through `@prisma/config` | No. The command line only updates the database at the start, with files from this project. The API image leaves it out | Prisma 8, a larger change |
