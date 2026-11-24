/// <reference lib="webworker" />
import { EngineHost } from './handlers';
import type { Request, Response } from './protocol';

const host = new EngineHost();
const post = (m: Response) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = (e: MessageEvent<Request>) => {
  const { id, op } = e.data;
  const t0 = performance.now();
  try {
    const result = host.run(op, (msg) => post({ id, progress: msg }));
    post({ id, ok: true, result, ms: performance.now() - t0 });
  } catch (err) {
    post({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
