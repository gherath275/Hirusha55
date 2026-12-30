import fs from 'node:fs/promises';
import path from 'node:path';
import type { Driver, Row } from './store.js';

interface DbShape {
  collections: Record<string, Row[]>;
  counters: Record<string, number>;
}

/**
 * Built-in persistent store: a single JSON document written atomically
 * (temp file + rename). Used when no Google Apps Script database is configured.
 * All operations are serialised by the Store queue, so no locking is needed here.
 */
export class LocalDriver implements Driver {
  private db: DbShape = { collections: {}, counters: {} };

  constructor(private file: string) {}

  async init(collections: Record<string, string[]>): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.db = {
        collections: parsed.collections || {},
        counters: parsed.counters || {},
      };
    } catch {
      this.db = { collections: {}, counters: {} };
      await this.flush();
    }
    let changed = false;
    for (const name of Object.keys(collections)) {
      if (!Array.isArray(this.db.collections[name])) {
        this.db.collections[name] = [];
        changed = true;
      }
    }
    if (changed) await this.flush();
  }

  async loadAll(): Promise<{ collections: Record<string, Row[]>; counters: Record<string, number> }> {
    return {
      collections: JSON.parse(JSON.stringify(this.db.collections)),
      counters: { ...this.db.counters },
    };
  }

  async insert(coll: string, row: Row): Promise<void> {
    if (!this.db.collections[coll]) this.db.collections[coll] = [];
    this.db.collections[coll].push(JSON.parse(JSON.stringify(row)));
    await this.flush();
  }

  async update(coll: string, id: string, row: Row): Promise<void> {
    const rows = this.db.collections[coll] || (this.db.collections[coll] = []);
    const index = rows.findIndex((r) => r.id === id);
    if (index === -1) {
      rows.push(JSON.parse(JSON.stringify(row)));
    } else {
      rows[index] = JSON.parse(JSON.stringify(row));
    }
    await this.flush();
  }

  async remove(coll: string, id: string): Promise<void> {
    const rows = this.db.collections[coll] || (this.db.collections[coll] = []);
    const index = rows.findIndex((r) => r.id === id);
    if (index !== -1) rows.splice(index, 1);
    await this.flush();
  }

  async nextCounter(key: string): Promise<number> {
    const next = (Number(this.db.counters[key]) || 0) + 1;
    this.db.counters[key] = next;
    await this.flush();
    return next;
  }

  private async flush(): Promise<void> {
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.db, null, 1), 'utf8');
    await fs.rename(tmp, this.file);
  }
}
