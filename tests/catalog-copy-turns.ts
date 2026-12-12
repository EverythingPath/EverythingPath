import type { TestConvex } from 'convex-test';
import { afterEach, beforeEach, vi } from 'vitest';
import type schema from '../convex/schema';

/**
 * Runs the campaign catalog turns a customize or an edit of a campaign
 * definition scheduled (`convex/catalogCopyTurns.ts`), and the turns they
 * schedule, until none is pending or running. It works with real timers,
 * with every timer faked and with only `Date` faked: it fires only the
 * timers due now and yields to the event loop between steps. Other
 * scheduled functions run only if they are due now.
 */
export async function runCatalogCopyTurns(t: TestConvex<typeof schema>) {
  for (let step = 0; step < 1000; step++) {
    if (vi.isFakeTimers()) vi.advanceTimersByTime(0);
    await new Promise<void>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port2.onmessage = () => {
        port1.close();
        resolve();
      };
      port1.postMessage(null);
    });
    await t.finishInProgressScheduledFunctions();
    const isOpen = await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).some(
        (job) =>
          job.name.startsWith('catalogCopyTurns') &&
          (job.state.kind === 'pending' || job.state.kind === 'inProgress'),
      ),
    );
    if (!isOpen) return;
  }
  throw new Error('Campaign catalog turns did not finish');
}

/**
 * Holds each test's scheduled functions until the test runs them (with
 * `runCatalogCopyTurns` or `finishAllScheduledFunctions`), by faking
 * `setTimeout` alone for the test. With real timers convex-test starts a
 * scheduled function inside the async context of the mutation that
 * scheduled it, so the function takes no transaction lock and can run in
 * the middle of the test's next call; a held function runs between calls.
 * For files whose writes schedule campaign catalog turns
 * (`customizeForCampaign`, `editDefinition`) in a campaign with more than one
 * Character.
 */
export function holdScheduledFunctions() {
  beforeEach(holdTimers);
  afterEach(() => {
    vi.useRealTimers();
  });
}

/**
 * Fakes `setTimeout` alone, so scheduled functions wait for the test: what
 * `holdScheduledFunctions` installs, and what a helper that fakes every
 * timer for a while restores afterwards in such a file.
 */
export function holdTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
}
