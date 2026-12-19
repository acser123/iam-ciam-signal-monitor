# IAM & CIAM Signal Monitor

[Live dashboard](https://iam-ciam-signals.acser690814.chatgpt.site/) · [GitHub repository](https://github.com/acser123/iam-ciam-signal-monitor) · [Local setup](https://github.com/acser123/iam-ciam-signal-monitor/blob/main/README.md#local-d1-migrations)

This project tracks public vendor announcements for workforce and customer identity teams. Analysts use the Signals feed to review changes, link evidence to trends, compare vendors and export findings. A newly collected item starts as an **unverified lead**. Check the original source and its publication date before relying on it in a comparison.

## Standalone branch

This branch forks the hosted app at 81e2f33, including oversized-page discovery and atomic collection writes. Use the [standalone instructions](README.md) for installation, storage and testing. The sections below describe the hosted baseline and its history.

The local build in `local/build.mjs` bundles the dashboard and six API paths. It maps hosted identity and database imports to `local/identity.ts` and `local/database.ts`. Only `local/server.ts` exposes the app to HTTP. It accepts loopback access and checks write origins. The SQLite adapter applies pending migrations at startup and executes batches transactionally. `local/schedule.ts` runs the existing on-demand collector independently of the browser. The hosted job system and hosted release process are not used in this branch.

## Hosted baseline

The application baseline for this handoff is [45eeefd](https://github.com/acser123/iam-ciam-signal-monitor/commit/45eeefd36baba81ed5e0a891353dfcc151b9f681). At that revision the GitHub and deployed source trees matched. GitHub is public. The hosted dashboard has a separate, restricted audience. Keep production credentials and private database exports out of Git.

The monitor began as a copy of Agent Signal adapted to the layout, vendor list and evidence model of [Identity Signal](https://identity-signal-monitor.acser690814.chatgpt.site/). Both originals remain separate. The initial import included 18 vendors, 56 sources, 204 announcements and 33 trends. These are seed counts. The hosted database changes as people review and collect signals.

**First operational check:** Open Sources as the owner and test one busy vendor before starting a full collection. A live, end-to-end run across all vendors remains unverified after the checkpoint update. No recurring collection schedule was configured during this project.

## How the application fits together

| Area | Where to start | Responsibility |
| --- | --- | --- |
| Dashboard | `app/page.tsx`, `app/globals.css` | Signals, comparisons, trends, profiles, source management, watchlist, methodology and exports |
| Evidence and comparisons | `lib/vendors.ts`, `lib/criteria.ts`, `lib/rankings.ts`, `lib/signal-trends.ts`, `lib/customer-evidence.ts` | Vendor names, assessment criteria, weights, evidence links and customer evidence |
| Storage | `lib/store.ts`, `lib/iam-migration.ts`, `lib/research.json`, `drizzle/` | Initial research import, synchronization between research tables and dashboard records, revisions and edit history |
| Owner access | `app/chatgpt-auth.ts`, `lib/owner.ts`, `lib/access.ts` | Hosted identity and authorization checks. Review the owner mapping before deploying a fork. |
| Manual collection | `app/api/collect-source/route.ts`, `lib/manual-collection.ts`, `lib/collection-settings.ts` | Retrieve and parse public sources, deduplicate findings, save leads, results and per-source checkpoints |
| Batch execution | `app/CollectAllSourcesButton.tsx`, `lib/source-queue.ts`, `lib/check-source.ts` | Progress, concurrency, timeouts, continuation and stopping |
| Health | `app/CollectionHealth.tsx`, `app/api/collection-plan/route.ts`, `lib/manual-health.ts`, `lib/collection-health.ts` | Latest manual results, scheduled periods, retrieval gaps and review backlog |
| Scheduled processing | `lib/source-polling.ts`, `lib/collection-jobs.ts`, `lib/chunked-collection.ts`, `lib/review-queue.ts` | Plan periods in Eastern Time, retain retrieval progress and queue candidates for review independently |

The TypeScript application uses React and Vinext on a Cloudflare Worker with a D1 database bound as `DB`. On initialization, `research_imports` guards the seed import. Editing the seed file alone will not update an initialized database. Preserve existing records, owner edits and revision history when changing the schema or synchronization logic.

## Collection behavior to preserve

- **Collect all sources** runs across vendors regardless of dashboard filters and includes paused sources for that run only. **Enabled only** respects pauses. Keep the browser page open while the batch runs.
- Two workers process sources concurrently. The progress bar counts processed sources. Each attempt starts with the vendor and URL. An active manual check is skipped by the batch. Pending reviews never gate retrieval. Stop lets active requests settle and prevents new work.
- Each source gets up to three passes per action. Each pass has its own page, request, time and download limits. Defaults include nine pages, 40 requests, 45 seconds, 15 MB total and a seven-day lookback. Individual source settings take precedence.
- When a pass runs out of budget, `manual_cursors` stores remaining URLs, visited URLs, the original date window and prior issues. **Resume collection** or the next batch continues the queue. Completion clears it. Changing the source URL, vendor ID or effective settings invalidates it. An old warning from before this feature has no saved queue.
- Depth and discovery settings still apply. The collector caps discovery at 500 visited and pending URLs combined and skips URLs longer than 2,048 characters. JavaScript-only pages, blocked requests and unsupported redirects can leave real gaps. A zero-signal check cannot establish that the vendor published nothing.

## Reading collection health

Sources refreshes health every ten seconds while visible and offers a manual refresh. The health endpoint is `GET /api/collection-plan?health=1`. The current batch combines counts across passes. The source record describes the latest pass, so the two totals can differ.

| Status | Meaning and next action |
| --- | --- |
| Checking / Interrupted | An attempt started. After its time budget plus 45 seconds without completion, inspect the prior result and retry. |
| Queued | Links remain. Resume the check to continue through the saved window. |
| Retrieved | The pass read usable pages without recorded limits or errors. Editorial review is separate. |
| Partial | Some data was read, but errors, limits or earlier issues remain. Inspect the error and attempt history. |
| Failed | No usable page was read or the collector reported failure. Check the URL, HTTP response and limits. |
| Not checked / URL changed | No applicable result exists for the current address. Run a fresh check. |

Scheduled coverage counts enabled sources with a polling period. Paused and manual-only sources are excluded. A manual download does not mark a scheduled period reviewed. Treat rankings cautiously when source coverage differs.

## Hosted branch verification and release

Use Node.js 22.13 or newer and the committed npm lockfile. From the repository root run:

```sh
npm run install:ci
node_modules/.bin/tsx --test tests/*.ts
npm run build
```

For a local database, follow the [D1 instructions](https://github.com/acser123/iam-ciam-signal-monitor/blob/main/README.md#local-d1-migrations) after building. Apply only pending SQL files in ascending order, through `0007_manual_cursors.sql` at this baseline. Start the development server with `npm run dev`. Hosted identity and production records are separate from local state.

The baseline passed 50 automated tests. A local database test with simulated responses confirmed that the queue decreased from two links to one to zero and the checkpoint was deleted. The hosted table was verified after deployment.

For an application release, compare the GitHub and Sites checkouts before editing. The repositories have different commit histories. Publish the existing Site through Sites using `.openai/hosting.json`, preserve its audience and database binding, then verify the deployment and migrations. A GitHub push alone does not publish the dashboard.

## Follow-up checks

1. Confirm that a real multi-pass source advances across a reload. Compare its vendor, URL, timestamps and counts with the attempt history. Check that the final pass clears the queue.
2. Run an enabled-only batch while one source is already being checked. Confirm other vendors advance, pending reviews remain available and stopping leaves saved work resumable.
3. Investigate recurring source-specific failures before raising limits. For long queues, check the saved date window and run a fresh check after completion to catch newer releases.
4. If unattended collection is needed, configure and verify a scheduler separately. Keep any collector token in hosted secret settings and check that scheduled jobs actually advance before reporting coverage.

## GitHub milestones

- [15dda7a](https://github.com/acser123/iam-ciam-signal-monitor/commit/15dda7a) imported the dashboard, research, exports and nonblocking batch collector.
- [f53e247](https://github.com/acser123/iam-ciam-signal-monitor/commit/f53e247) separated manual retrieval from reviewed coverage and added health refreshes.
- [45eeefd](https://github.com/acser123/iam-ciam-signal-monitor/commit/45eeefd) replaced discarded discovery queues with resumable passes.
