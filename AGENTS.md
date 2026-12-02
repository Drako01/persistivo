# Engineering contract

Read [docs/PROMPT_MAESTRO.md](docs/PROMPT_MAESTRO.md) first, then its referenced documents. [Roadmap](docs/ROADMAP.md) sets implementation order; [acceptance checklist](docs/ACCEPTANCE_CHECKLIST.md) records actual evidence. Do not implement before reading safety and UX contracts. Keep source databases read-only, write only to explicitly authorized owned disposable targets. The Activity Bar launches a central editor WebviewPanel on one click, never a sidebar dashboard; Vivativo is the mandatory UX benchmark. No automatic publication or merge without authorization. Preserve original MIT license and proposed identity until owner approval.

Read [docs/CONTINUITY_STATE.md](docs/CONTINUITY_STATE.md) if present, on main and the active branch; reconcile it with live refs/PRs/CI. Update it on significant increments, before opening PRs, and at session end. Never infer qualification from a checkpoint alone.

## Full-package delivery gate — owner 2026-12-01

Do not open or enable AutoMerge on a package PR until 100% of its agreed functional implementation scope is complete, including integrations and tests. Preserve intermediate code on the active branch; do not present partial work as delivery. Do not confuse code completion with qualification: unexecuted checks remain pending, never bypass protections or claim production readiness without evidence. No next package until prerequisites are satisfied. Scheduled automation disabled; continue only in requested sessions.

## Mandatory release destinations

Every owner-authorized version must publish the same qualified VSIX to GitHub Releases, Visual Studio Marketplace and Open VSX. GitHub Releases must include changelog notes, checksum, SBOM and qualification evidence. Never rebuild, replace an existing asset, bypass quality gates or publish on an ordinary merge. Partial destination failures remain explicit and recoverable.
