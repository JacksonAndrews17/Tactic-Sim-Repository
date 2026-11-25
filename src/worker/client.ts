/** UI-side client for the engine worker: promise per request, progress callback. */
import type { Op, OpResult, Response } from './protocol';

type Pending = { resolve: (r: OpResult) => void; reject: (e: Error) => void; progress?: (m: string) => void };

export class EngineClient {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<Response>) => {
      const m = e.data;
      const p = this.pending.get(m.id);
      if (!p) return;
      if ('progress' in m) { p.progress?.(m.progress); return; }
      this.pending.delete(m.id);
      if (m.ok) p.resolve(m.result);
      else p.reject(new Error(m.error));
    };
  }

  call<T extends OpResult>(op: Op, progress?: (m: string) => void): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: OpResult) => void, reject, progress });
      this.worker.postMessage({ id, op });
    });
  }
}

let client: EngineClient | null = null;
export function engine(): EngineClient {
  if (!client) client = new EngineClient();
  return client;
}
