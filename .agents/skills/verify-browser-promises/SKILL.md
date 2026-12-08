---
name: verify-browser-promises
description: Verify browser compatibility when changing deferred promises, retry delays, abort handlers, or lookup deadlines in the Gnoswap web app. Use when reviewing Promise.withResolvers usage or testing browsers without it.
---

# Verify browser promises

1. From `packages/web`, run `yarn eslint <changed runtime files>`. Browser code must not rely on `Promise.withResolvers`; use the Promise constructor rather than shipping the Jest polyfill. Test fixtures may continue using the Jest-only helper.
2. Exercise the affected branch, not just its initial successful request. For a retry, return pending first and then success. For a deadline, hold the lookup open and advance the timer; verify both timeout and cancellation. Confirm the caller receives the expected result and no retry runs after cancellation.
3. Run the focused Jest specs. To verify compatibility, temporarily disable `Promise.withResolvers` **after Jest setup** for the relevant case and restore it in cleanup. Create any test-controlled promises before disabling it. A passing test with only the default setup does not prove compatibility.
4. Report the lint result and which retry, deadline, or abort cases ran without the API. Distinguish jsdom verification from an actual browser run.
