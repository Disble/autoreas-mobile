# Release speed

Objective: cut the GitHub release wall time (tag push to published release) by at least 66.67 %, from the v2.9.0 baseline of about 32 min to 10 min 40 s or less.
Branch: `ci/release-speed` (from `main` a42ee93). Delivery strategy: `ask-on-risk`. Test runner: `npx jest tests/scripts` (workflow policy tests are static text assertions over `.github/workflows/release.yml`).

## Specs

- **S1** — "reducir los tiempos cuanto mínimo un 66.67%". Baseline: v2.9.0, run `48199086543`, 32m12s; the last six releases ranged 24–34 min. Target: 10m40s or less, measured on a real run.
- **S2** — Release APK carries `arm64-v8a` only. Owner: "Ok, la 1 te acepto." A guard fails the release when the APK carries any other architecture or none.
- **S3** — `build` starts together with `guard` instead of after it. `publish` must still never run unless `guard` succeeded.
- **S4** — A cache that a tag run can read (default-branch writer). NOT approved yet: "La 2 tengo una pregunta. ¿Eso nos consume algún tipo de cuota? Porque esa sería mi preocupación."
- **S5** — The release build may reuse compiled outputs, under the owner's condition: "te lo acepto, pero tienes que garantizarme que la app se va a generar con la misma calidad de siempre." Acceptance: on the same commit, an APK built with reuse and one built from scratch have the same contents (code, native libraries, JS bundle, resources, manifest), compared file by file, with the from-scratch-twice difference as the noise floor. Reuse stays off until that comparison passes.
- **S6** — Reuse of the C++ outputs for the remaining architecture (ccache). Depends on S4.
- **S7** — A rehearsal mode that runs the whole pipeline without publishing, so each step is measured without spending a version number. (Assumption: proposed by the agent, not yet answered by the owner.)

## Tasks

| ID | Specs | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S2, S3 | inline (no writer trigger: one unit, ~100 lines) | done, unmeasured on CI | `1e8cd5f`, hardened in the following commit (L6) |
| T2 | S4, S5 | pending owner decision on S4 | not started | — |
| T3 | S6 | blocked by T2 | not started | — |
| T4 | S7 | pending owner answer | not started | — |
| T5 | S1 | measure each step on a real or rehearsal run; append rows to `docs/logbooks/build-performance.md` | not started | — |

## Log

- **L1** (2026-12-08, owner, verbatim): "Necesitamos subir los tiempos de releases en GitHub. Con subir, bueno, me refiero a subir la velocidad, pero realmente hay que bajarlos. Mi punto es que vas a hacer una auditoría completa sobre las releases en GitHub y vas a hacer un plan de mejora para reducir los tiempos cuanto mínimo un 66.67%."
- **L2** (2026-12-08) Audit of v2.9.0 (run `48199086543`). Critical path: `guard` 2m06 → `build` 27m57 → `publish` ~10 s. Inside `build`: 86 s before Gradle; Gradle 26m02, `1194 actionable tasks: 1194 executed`. Wall windows: startup 57 s; build logic and library compile ~5 min; library CMake for four ABIs ~8 min; app CMake 76 s for arm64 then 5m30 for the other three, serial; R8 212 s. Tasks tagged `armeabi-v7a`/`x86`/`x86_64` own about 582 s. `native` 11m51 in parallel (Gradle 11m17, first test task 6.5 min in). Estimated plan: S2 −9.7 min, S3 −2 min, S4+S5 −6 to −8 min, S6 −2.5 min, trims −1 min → 8–11 min. All estimates, none measured.
- **L3** (2026-12-08, owner, verbatim): "Ok, la 1 te acepto. La 2 tengo una pregunta. ¿Eso nos consume algún tipo de cuota? Porque esa sería mi preocupación. Y la punto número 3 es, te lo acepto, pero tienes que garantizarme que la app se va a generar con la misma calidad de siempre."
- **L4** (2026-12-08) Decisions this feature reopens: C8 (drop `x86`/`x86_64`) was on stand-by in `odd/tasks/build-resource-optimization.md`; a default-branch cache writer was declined on 2026-09-26; the Gradle build cache was kept off for the shipped artifact by design. S2 goes further than C8: it also drops `armeabi-v7a`.
- **L5** (2026-12-08) T1 written test-first: three new cases in `tests/scripts/release-workflow-cache.test.ts` failed (3 failed, 14 passed), then passed after the workflow change (`tests/scripts`: 7 suites, 132 tests). Side effect to know: with S3, a tag that fails `guard` still runs one build to the end; that build consumes an EAS remote `versionCode`, leaving a gap in the sequence (harmless: the publish check only requires it to grow). Not verified on a runner; the first release after the merge is the measurement.
- **L6** (2026-12-08) Independent verifier on `1e8cd5f`: S2 and S3 pass; publish never runs with a failed guard (six cases traced); docs carry no false statement. One release-affecting risk, fixed: the architecture guard used `unzip -Z1 "$APK" 'lib/*'`, whose pattern does not cross `/` on every unzip build and whose `cut` yields an empty name for a bare `lib/` directory entry, so a valid APK could fail. The guard now lists every entry and filters `^lib/[^/]+/.`; run against three sample packages: arm64 only with directory entries passes, four architectures fail, no native libraries fail with the guard's own message. Unproven until a real run: that `eas build --local` hands `ORG_GRADLE_PROJECT_reactNativeArchitectures` to Gradle on the runner (it does in the Docker build); the guard fails the release if it does not.
- **L7** (2026-12-08) Native review of `a42ee93..bcbff8e` (lenses risk and reliability, owner consent granted): approved and acknowledged, lineage `review-e542890470095074`. Four non-blocking notes, left as later work: the architecture setting is unproven on the runner until a real run; the architecture guard is pinned as text, never executed by a test; a rejected tag still runs one build; the publish-gate test pins only the guard-success fragment of the condition.
