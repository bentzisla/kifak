# Deep chapter drafts waiting for their unit

The deep chapters (ADR 0026) of units that are not on `main` yet. Each file becomes
`content/units/<unit>/deep.yaml` when its unit lands from the `section4` branch.

A chapter copies its lesson's exercises verbatim, so regenerate the file from the unit's final lessons
before moving it: the beats stay, the copied exercises must match the lessons as they ship. Both files were
validated and played (m and f) against the `section4` lessons of 2026-10-23.

Ben has not learned these units yet, so they ship without `draft` and he reviews them while he learns (ADR 0026 §8).
