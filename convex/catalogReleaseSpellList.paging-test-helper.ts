import type { TestAPI } from 'vitest';

// Test code only. The two dots keep Convex from bundling this file.

type Syscall = (op: string, arg: string) => Promise<string>;
type PageRequest = {
  endCursor?: string | null;
  maximumRowsRead?: number | null;
  maximumBytesRead?: number | null;
  query: { source: { type: string } };
};

/**
 * Makes convex-test's paginate behave as a Convex deployment does where the
 * two differ, until the returned function is called:
 * - a read with an `endCursor` reads its whole interval, ignoring
 *   `maximumRowsRead` and `maximumBytesRead` (the backend's
 *   `crates/database/src/query/index_range.rs`, "for correctness we need to
 *   process the entire interval"); convex-test applies them;
 * - a full-text search read enforces neither and names no `splitCursor`
 *   (`search_query.rs`; the client's `pagination.ts`, "not enforced for
 *   search queries"); convex-test enforces both and names one.
 */
export function productionPaging() {
  const host = (globalThis as unknown as { Convex: object }).Convex;
  const descriptor = Object.getOwnPropertyDescriptor(host, 'asyncSyscall');
  const getSyscall = descriptor?.get?.bind(host);
  if (!descriptor || !getSyscall)
    throw new Error('No Convex.asyncSyscall getter');
  Object.defineProperty(host, 'asyncSyscall', {
    configurable: true,
    get() {
      const syscall = getSyscall() as Syscall;
      return (op: string, arg: string) => {
        if (op !== '1.0/queryPage') return syscall(op, arg);
        const request = JSON.parse(arg) as PageRequest;
        const isSearch = request.query.source.type === 'Search';
        if (!request.endCursor && !isSearch) return syscall(op, arg);
        const answer = syscall(
          op,
          JSON.stringify({
            ...request,
            maximumRowsRead: null,
            maximumBytesRead: null,
          }),
        );
        if (!isSearch) return answer;
        return answer.then((text) =>
          JSON.stringify({ ...JSON.parse(text), splitCursor: null }),
        );
      };
    },
  });
  return () => {
    Object.defineProperty(host, 'asyncSyscall', descriptor);
  };
}

/** A case's body, run with `productionPaging` in force. */
function underProductionPaging<Args extends unknown[]>(
  body: (...args: Args) => unknown,
) {
  return async (...args: Args) => {
    const restore = productionPaging();
    try {
      return await body(...args);
    } finally {
      restore();
    }
  };
}

/** The suffix of a case's name when it runs under `productionPaging`. */
export const productionPagingName = '(production paging)';

type Cases = {
  (name: string, body: () => unknown, timeout?: number): void;
  each<const Row extends readonly unknown[]>(
    rows: readonly Row[],
  ): (name: string, body: (...row: [...Row]) => unknown, timeout?: number) => void;
};

/**
 * `test` and `test.each` that register each case twice: as convex-test pages,
 * and under `productionPaging`, named with `productionPagingName`. A case
 * whose lists differ between the two shows a paging the deployment does
 * differently.
 */
export function inBothPagings(test: TestAPI): Cases {
  const cases = (name: string, body: () => unknown, timeout?: number) => {
    test(name, body, timeout);
    test(
      `${name} ${productionPagingName}`,
      underProductionPaging(body),
      timeout,
    );
  };
  cases.each =
    <const Row extends readonly unknown[]>(rows: readonly Row[]) =>
    (name: string, body: (...row: [...Row]) => unknown, timeout?: number) => {
      const register = test.each(rows as Row[]) as unknown as (
        name: string,
        body: (...row: [...Row]) => unknown,
        timeout?: number,
      ) => void;
      register(name, body, timeout);
      register(
        `${name} ${productionPagingName}`,
        underProductionPaging(body),
        timeout,
      );
    };
  return cases;
}
