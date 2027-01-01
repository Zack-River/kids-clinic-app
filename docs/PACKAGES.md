# Known faults in packages

`npm audit` runs in every phase 9 check. A fault that is not explained here fails the check.
None of these packages is inside the production images. The check looks for them there.

| Fault | Package | Comes with | Can it hurt a clinic? | What fixes it |
| --- | --- | --- | --- | --- |
| [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) | `effect` | The Prisma command line, through `@prisma/config` | No. The command line only updates the database at the start, with files from this project. The API image leaves it out | Prisma 8, a larger change |

## Versions this project insists on

`overrides` in `api/package.json` asks for a newer version than another package does.

| Package | Why |
| --- | --- |
| `glob` | [GHSA-ph72-6qx5-m2gq](https://github.com/advisories/GHSA-ph72-6qx5-m2gq) and [GHSA-w4g8-mp59-hhc3](https://github.com/advisories/GHSA-w4g8-mp59-hhc3) are fixed in 15.0.14. The web server's file package asks for 14. Remove this line when it asks for a fixed one |
| `minimatch` | [GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr) is fixed in 11.0.25. The Nest command line asks for exactly 11.0.10, and the web server would share that copy. Remove this line when Nest asks for a fixed one |
