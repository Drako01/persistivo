# Production validation

## Executed evidence — 2026-12-02

- Base: PR #30 merged at `0ea3ba90bd4983e2c6d3682e5319aeac0e6952da`;
  [Quality 46957079685](https://github.com/Drako01/persistivo/actions/runs/46957079685) passed all platforms.
- VS Code 1.147.0 official Windows x64 archive: installed extension, native SQLite 3.53.4;
  central lifecycle, real configured analysis, rehearsal, down/forward, independent backup/restore,
  denied approval, expected failure, cancellation, cleanup and source preservation PASS.
- VS Code 1.149.0 Windows x64: the same installed-code scenarios PASS with SQLite 3.54.1.
- Normal installed UI: one Activity Bar click opened the central panel; offline analysis detected the
  synthetic DROP TABLE; export selected by keyboard opened a redacted Markdown document.
- Normal installed UI: exact provisioning and execution digests were independently reviewed and entered;
  synthetic SQLite rehearsal completed with PASS, CLEANED and verified backup. Four stages and invariant
  observations were visible in the Control Center. Source files were not modified by execution.
- EN/es-AR changes were exercised manually; all three locale changes are checked by the real host suite.
- Light Modern, Dark Modern and Dark High Contrast were inspected. Four editor zoom increments
  (approximately 207%) retained readable wrapped content. Keyboard/native-dialog focus regression fixed.
- Screenshots under `assets/screenshots` are raw captures of the normal installed extension with synthetic data.

## Qualification boundaries

The installed smoke loads exact installed bytes through Extension Development Host; normal-mode pointer,
keyboard, export and rehearsal checks above were executed separately. Accessibility-tree inspection is not
an accreditation by a human screen-reader user. Remote workspaces and production databases are not qualified.
Server Docker integration runs separately on eligible Linux CI; Windows Docker runtime is not advertised.

New branch CI, final artifact digest and current source revision are recorded in the generated
`dist/release/qualification.json` and PR checks. Do not reuse an older VSIX digest for changed bytes.
Publisher OIDC account registration and actual registry upload remain owner operations; no publication
has been performed in this preparation session. Local database evidence remains release INCONCLUSIVE.
