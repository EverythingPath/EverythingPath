import { act, renderHook } from '@testing-library/react';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { createElement, type ReactNode } from 'react';
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi,
  type MockInstance,
} from 'vitest';
import { api } from '@convex/_generated/api';
import { buildCharacterSheetView } from './character-sheet-view-model';
import { buildSheet } from './character-sheet-test-fixture';
import { catalogRuntimeCompatibility } from '../../lib/catalog/runtime-compatibility';
import { useCharacterSpellBrowser } from './use-character-spell-browser';
import { useCharacterSpellsRoute } from './use-character-spells-route';

// spell-browser-add-paging (PRD #251, LA2): the hook pages the Spell browser
// with convex-helpers' `usePaginatedQuery`, which pins each loaded page at
// its end, so an Add or a removal re-runs the pages with their ends and they
// stay whole. The helper runs for real here, over a client whose query
// subscriptions the test answers.

const params = vi.hoisted(() => ({ value: new URLSearchParams('add=1') }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => params.value,
  usePathname: () => '/characters/character-1/spells',
  useRouter: () => ({ replace: vi.fn() }),
}));

type PaginationOpts = {
  cursor: string | null;
  numItems: number;
  endCursor?: string;
};

const row = (name: string) => ({
  catalogEntryId: `entry-${name}`,
  ruleIdentity: `spell:${name}`,
  name,
  school: 'evo',
  description: '',
  spellLevel: 1,
  onList: true,
  recorded: false,
  catalogReleaseNumber: null,
});
const firstEnd = 'release-range:1:0:["Magic Missile",1]';
const pages = {
  first: {
    page: [row('Magic Missile')],
    isDone: false,
    continueCursor: firstEnd,
  },
  last: { page: [row('Shield')], isDone: true, continueCursor: 'done' },
};
const invalidCursor = new ConvexError(
  'InvalidCursor: this Spell browser cursor resumes past the page row budget; the search starts again',
);
const browserInfo = {
  catalogReleaseNumber: null,
  levels: [1],
  defaultLevel: 1,
  schools: ['evo'],
};

/** The test's answers, and every browser page the client subscribed to. */
const server = {
  secondPage: 'last' as 'last' | 'invalid',
  subscribed: new Set<string>(),
};

/** A browse call's pagination options, or null for another query's. */
function paginationOf(args: unknown) {
  return typeof args === 'object' && args !== null && 'paginationOpts' in args
    ? (args.paginationOpts as PaginationOpts)
    : null;
}

function answer(name: string, args: unknown) {
  if (name === getFunctionName(api.characterSheetSpells.browserInfo))
    return browserInfo;
  const pagination = paginationOf(args);
  if (name !== getFunctionName(api.characterSheetSpells.browse) || !pagination)
    throw new Error(`Unexpected query ${name}`);
  const { cursor } = pagination;
  if (cursor === null) return pages.first;
  if (cursor === firstEnd && server.secondPage === 'last') return pages.last;
  throw invalidCursor;
}

let client: ConvexReactClient;
let warn: MockInstance;
beforeEach(() => {
  server.secondPage = 'last';
  server.subscribed.clear();
  params.value = new URLSearchParams('add=1');
  vi.spyOn(ConvexReactClient.prototype, 'watchQuery').mockImplementation(
    (query, ...rest) => {
      const name = getFunctionName(query);
      const args: unknown = rest[0];
      const key = JSON.stringify(paginationOf(args));
      return {
        localQueryResult: () => answer(name, args),
        journal: () => undefined,
        onUpdate: () => {
          if (name === getFunctionName(api.characterSheetSpells.browse))
            server.subscribed.add(key);
          return () => server.subscribed.delete(key);
        },
      };
    },
  );
  // The helper warns when it starts its pages again.
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  client = new ConvexReactClient('https://unused.convex.cloud');
});
afterEach(async () => {
  await client.close();
  vi.restoreAllMocks();
});

const snapshot = buildSheet({
  levels: [{ id: 'caster', classId: 'wizard', hp: 8 }],
});
const sheet = buildCharacterSheetView({
  ...snapshot,
  catalogView: {
    releaseNumber: null,
    calculationIdentity: catalogRuntimeCompatibility.calculation,
    resources: { castingTables: undefined },
    legalInputs: null,
    definitions: snapshot.catalogEntries,
    advisories: [],
  },
});

function renderBrowser() {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(ConvexProvider, { client }, children);
  return renderHook(
    () => {
      const route = useCharacterSpellsRoute(sheet.calculated.spellcastings);
      return useCharacterSpellBrowser({
        scope: { characterId: sheet.character._id },
        sheet,
        route,
      });
    },
    { wrapper },
  );
}

const names = (view: ReturnType<typeof renderBrowser>) =>
  view.result.current.browser.results.map((found) => found.name);
const subscribed = () =>
  [...server.subscribed].map((key): PaginationOpts => JSON.parse(key));

test('Load more pins page 0 at its continueCursor and opens page 1 there, unpinned', () => {
  const view = renderBrowser();
  expect(names(view)).toEqual(['Magic Missile']);
  expect(view.result.current.browser.status).toBe('CanLoadMore');
  expect(subscribed()).toEqual([{ cursor: null, numItems: 25 }]);
  act(() => view.result.current.loadMore());
  expect(subscribed()).toEqual([
    { cursor: null, numItems: 25, endCursor: firstEnd },
    { cursor: firstEnd, numItems: 25 },
  ]);
  expect(names(view)).toEqual(['Magic Missile', 'Shield']);
  expect(view.result.current.browser.status).toBe('Exhausted');
});

test('an InvalidCursor answer starts the pages again from an unpinned page 0', () => {
  server.secondPage = 'invalid';
  const view = renderBrowser();
  act(() => view.result.current.loadMore());
  expect(subscribed()).toEqual([{ cursor: null, numItems: 25 }]);
  expect(names(view)).toEqual(['Magic Missile']);
  expect(view.result.current.browser.status).toBe('CanLoadMore');
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('resetting pagination state'),
  );
});
