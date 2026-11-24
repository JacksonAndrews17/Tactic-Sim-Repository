import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** CLAUDE.md: no em dashes in user-facing copy. Scans every source file the UI or engine can show. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|css|html)$/.test(f) ? [p] : [];
  });
}

describe('copy', () => {
  it('has no em dashes in source that reaches the screen', () => {
    const offenders = [...files('src'), 'index.html'].filter((f) => readFileSync(f, 'utf8').includes('—'));
    expect(offenders).toEqual([]);
  });
});
