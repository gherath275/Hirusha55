import { COLLECTIONS } from './schema.js';

export type Row = Record<string, any>;

export interface Driver {
  init(collections: Record<string, string[]>): Promise<void>;
  loadAll(): Promise<{ collections: Record<string, Row[]>; counters: Record<string, number> }>;
  insert(coll: string, row: Row): Promise<void>;
  update(coll: string, id: string, row: Row): Promise<void>;
  remove(coll: string, id: string): Promise<void>;
  nextCounter(key: string): Promise<number>;
}

/**
 * In-memory mirror with write-through persistence.
 *
 * The mirror is updated synchronously before any persistence await, so
 * check-then-write business logic (unique FF ID, unique email, team capacity)
 * is atomic inside the Node process. Every mutation is queued so the driver
 * sees writes in exactly the order they happened.
 */
export class Store {
  private data: Record<string, Row[]> = {};
  private counters: Record<string, number> = {};
  private queue: Promise<unknown> = Promise.resolve();
  public driverKind = 'local';

  constructor(private driver: Driver) {}

  async init(): Promise<void> {
    for (const name of Object.keys(COLLECTIONS)) this.data[name] = [];
    await this.driver.init(COLLECTIONS);
    const snapshot = await this.driver.loadAll();
    for (const name of Object.keys(COLLECTIONS)) {
      const rows = snapshot.collections[name];
      this.data[name] = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : [];
    }
    this.counters = snapshot.counters || {};
  }

  list<T = Row>(coll: string): T[] {
    if (!this.data[coll]) this.data[coll] = [];
    return this.data[coll] as T[];
  }

  find<T = Row>(coll: string, predicate: (row: T) => boolean): T[] {
    return this.list<T>(coll).filter(predicate);
  }

  findOne<T = Row>(coll: string, predicate: (row: T) => boolean): T | undefined {
    return this.list<T>(coll).find(predicate);
  }

  getById<T = Row>(coll: string, id: string): T | undefined {
    return this.findOne<T>(coll, (row: any) => row.id === id);
  }

  async insert(coll: string, row: Row): Promise<Row> {
    const copy = { ...row };
    this.list(coll).push(copy);
    await this.enqueue(() => this.driver.insert(coll, copy));
    return copy;
  }

  async update(coll: string, id: string, patch: Row): Promise<Row> {
    const row = this.getById(coll, id);
    if (!row) throw new Error(`Row ${id} not found in ${coll}`);
    Object.assign(row, patch);
    const copy = { ...row };
    await this.enqueue(() => this.driver.update(coll, id, copy));
    return row;
  }

  async remove(coll: string, id: string): Promise<boolean> {
    const rows = this.list(coll);
    const index = rows.findIndex((row) => row.id === id);
    if (index === -1) return false;
    rows.splice(index, 1);
    await this.enqueue(() => this.driver.remove(coll, id));
    return true;
  }

  /** Atomically reserve the next value of a sequence (YT-0001, YTE-0001 ...). */
  async nextCounter(key: string): Promise<number> {
    const value = await this.enqueue(() => this.driver.nextCounter(key));
    this.counters[key] = value;
    return value;
  }

  async whenIdle(): Promise<void> {
    await this.queue.catch(() => undefined);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

export function withId<T extends Row>(row: T, prefix = ''): T & { id: string } {
  if (row.id) return row as T & { id: string };
  const id = prefix ? `${prefix}_${Math.random().toString(16).slice(2, 14)}` : Math.random().toString(16).slice(2, 14);
  return { ...row, id };
}
