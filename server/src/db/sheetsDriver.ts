import { createHmac } from 'node:crypto';
import type { Driver, Row } from './store.js';

/**
 * Google Sheets database driver.
 *
 * Talks to the YT EVENT Google Apps Script Web App (see apps-script/Code.gs).
 * Every request is signed with HMAC-SHA256 over `<timestamp>.<body>` using the
 * shared secret from the environment, so the sheet endpoint rejects anything
 * that is not this server. Google credentials never reach the browser.
 */
export class SheetsDriver implements Driver {
  constructor(
    private url: string,
    private secret: string,
  ) {}

  private async call<T>(payload: Record<string, unknown>): Promise<T> {
    const body = JSON.stringify(payload);
    const ts = Date.now().toString();
    const signature = createHmac('sha256', this.secret).update(`${ts}.${body}`).digest('base64');
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'text/plain;charset=utf-8',
        'x-yte-ts': ts,
        'x-yte-sig': signature,
      },
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Google Sheets API error ${response.status}: ${text.slice(0, 300)}`);
    }
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`Google Sheets API returned a non JSON response: ${text.slice(0, 200)}`);
    }
    if (!parsed || parsed.ok === false) {
      throw new Error(`Google Sheets API rejected the request: ${parsed?.error || 'unknown error'}`);
    }
    return parsed.data as T;
  }

  async init(collections: Record<string, string[]>): Promise<void> {
    await this.call({ action: 'ensure', collections });
  }

  async loadAll(): Promise<{ collections: Record<string, Row[]>; counters: Record<string, number> }> {
    const data = await this.call<{ collections: Record<string, Row[]>; counters: Record<string, number> }>({
      action: 'bootstrap',
    });
    return {
      collections: data.collections || {},
      counters: data.counters || {},
    };
  }

  async insert(coll: string, row: Row): Promise<void> {
    await this.call({ action: 'insert', sheet: coll, row });
  }

  async update(coll: string, id: string, row: Row): Promise<void> {
    await this.call({ action: 'update', sheet: coll, id, row });
  }

  async remove(coll: string, id: string): Promise<void> {
    await this.call({ action: 'remove', sheet: coll, id });
  }

  async nextCounter(key: string): Promise<number> {
    const data = await this.call<{ value: number }>({ action: 'nextCounter', key });
    return Number(data.value);
  }
}
