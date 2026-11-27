/**
 * supabaseJsEdge.ts — the test double for the Edge Functions' supabase-js import.
 *
 * WHY THIS EXISTS (owner batch 12, S1). The two social Edge Functions import
 * `https://esm.sh/@supabase/supabase-js@2` — a Deno-style URL specifier that vitest cannot
 * resolve, and which, if it could, would open a real client against a real project. The
 * queue is empty in production, so pressing "Run due queue" proves nothing about whether
 * the worker works. `vitest.config.ts` aliases that one URL to this module, so the S1
 * integration test can import the REAL handler source
 * (`supabase/functions/social-candidate/index.ts`, `social-publish/index.ts`), capture the
 * handler through a stubbed `Deno.serve`, and run it against an in-memory database.
 *
 * NOTHING HERE TOUCHES A DATABASE. There is no URL, no key and no network: `installFakeState`
 * hands the client a plain object, and every row a test writes lives in the test process.
 *
 * Only the query shapes the two functions actually use are implemented. Anything else throws
 * a named error instead of resolving `undefined`, so a future call cannot make a test pass by
 * accident.
 */

export type FakeRow = Record<string, any>;
export type FakeDb = Record<string, FakeRow[]>;

export interface FakeResult {
  data: any;
  error: any;
}

export interface FakeState {
  /** table name → rows. A table appears on first access. */
  db: FakeDb;
  /** rpc name → result producer. An unimplemented rpc is an error, not a silent null. */
  rpc: Record<string, (args?: FakeRow) => FakeResult>;
  /** Every rpc call, in order — used to prove the worker never even claims under a kill switch. */
  rpcCalls: Array<{ name: string; args?: FakeRow }>;
  /** Inject database failures by table and operation, without touching a live client. */
  errors: Record<string, unknown>;
}

let current: FakeState | null = null;

/** Point the double at one state object. Called from `beforeEach` with a fresh state. */
export function installFakeState(state: FakeState): void {
  current = state;
}

/** An empty state: no rows, no rpcs, no calls. Each test fills in what it needs. */
export function makeFakeState(): FakeState {
  return { db: {}, rpc: {}, rpcCalls: [], errors: {} };
}

function state(): FakeState {
  if (!current) {
    throw new Error("installFakeState() was never called — the supabase-js double has no state.");
  }
  return current;
}

type Op = "select" | "update" | "insert" | "upsert";

/**
 * A thenable query builder. supabase-js returns a builder that is awaited directly
 * (`await client.from(t).update(v).eq("id", id)`), so this one implements `then` and runs
 * the operation at that moment — which is also what makes the row state observable the
 * instant the handler resolves.
 */
class Query implements PromiseLike<FakeResult> {
  private op: Op = "select";
  private payload: FakeRow | FakeRow[] | undefined;
  private opts: { onConflict?: string; ignoreDuplicates?: boolean } | undefined;
  private readonly filters: Array<(r: FakeRow) => boolean> = [];
  private limitN: number | null = null;
  private returnSelected = false;

  constructor(private readonly st: FakeState, private readonly table: string) {}

  private tableRows(): FakeRow[] {
    if (!this.st.db[this.table]) this.st.db[this.table] = [];
    return this.st.db[this.table];
  }

  private matched(): FakeRow[] {
    return this.tableRows().filter((r) => this.filters.every((f) => f(r)));
  }

  select(_columns?: string): this {
    if (this.op === "update") this.returnSelected = true;
    return this;
  }

  update(payload: FakeRow): this {
    this.op = "update";
    this.payload = payload;
    return this;
  }

  insert(payload: FakeRow | FakeRow[]): this {
    this.op = "insert";
    this.payload = payload;
    return this;
  }

  upsert(payload: FakeRow | FakeRow[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.op = "upsert";
    this.payload = payload;
    this.opts = opts;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push((r) => r[column] === value);
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push((r) => r[column] !== value);
    return this;
  }

  in(column: string, values: readonly unknown[]): this {
    this.filters.push((r) => values.includes(r[column]));
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  private run(): FakeResult {
    const error = this.st.errors[`${this.table}.${this.op}`];
    if (error) return { data: null, error };
    if (this.op === "select") {
      const rows = this.matched();
      return { data: this.limitN === null ? rows : rows.slice(0, this.limitN), error: null };
    }
    if (this.op === "insert") {
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
      for (const row of rows) this.tableRows().push({ ...row });
      return { data: null, error: null };
    }
    if (this.op === "upsert") {
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
      const key = this.opts?.onConflict;
      for (const row of rows) {
        const hit = key ? this.tableRows().find((r) => r[key] === row[key]) : undefined;
        if (hit && this.opts?.ignoreDuplicates) continue;
        if (hit) Object.assign(hit, row);
        else this.tableRows().push({ ...row });
      }
      return { data: null, error: null };
    }
    for (const row of this.matched()) Object.assign(row, this.payload as FakeRow);
    return { data: this.returnSelected ? this.matched() : null, error: null };
  }

  single(): Promise<FakeResult> {
    const result = this.run();
    if (result.error) return Promise.resolve(result);
    const rows = Array.isArray(result.data) ? result.data : [];
    if (rows.length > 1) return Promise.resolve({ data: null, error: { message: "multiple rows" } });
    return Promise.resolve({ data: rows[0] ?? null, error: null });
  }

  maybeSingle(): Promise<FakeResult> {
    return this.single();
  }

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

export interface FakeClient {
  from(table: string): Query;
  rpc(name: string, args?: FakeRow): Promise<FakeResult>;
}

/**
 * The module's `createClient`. The URL and the key are accepted and IGNORED on purpose: the
 * double must be unable to reach the project even if a secret were present in the test env.
 */
export function createClient(_url?: string, _key?: string, _options?: unknown): FakeClient {
  const st = state();
  return {
    from(table: string): Query {
      return new Query(st, table);
    },
    rpc(name: string, args?: FakeRow): Promise<FakeResult> {
      st.rpcCalls.push({ name, args });
      const fn = st.rpc[name];
      if (!fn) {
        return Promise.resolve({ data: null, error: { message: `rpc ${name} is not implemented by the fake` } });
      }
      return Promise.resolve(fn(args));
    },
  };
}
