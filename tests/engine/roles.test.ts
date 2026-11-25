import { describe, expect, it } from 'vitest';
import { rolesForSlot } from '../../src/engine/roles';
import { getShape } from '../../src/engine/shapes';

const ids = (ip: string, oop: string, slot: number, side: 'ip' | 'oop') => rolesForSlot(getShape(ip, 'ip'), getShape(oop, 'oop'), slot, side).map((r) => r.id);

describe('role options depend on the slot and the shape', () => {
  it('wingers cannot be channel forwards; strikers can', () => {
    expect(ids('4-3-3', '4-3-3', 7, 'ip')).not.toContain('cf-channel');
    expect(ids('4-3-3', '4-3-3', 10, 'ip')).toContain('cf-channel');
  });

  it('central midfielders are not offered the tracking wide role out of possession', () => {
    expect(ids('4-3-3', '4-3-3', 6, 'oop')).not.toContain('tracking-wide');
    expect(ids('4-3-3', '4-3-3', 7, 'oop')).toContain('tracking-wide');
  });

  it('an inverted full-back is only a full-back lane, even when that lane steps into midfield', () => {
    // 2-3-5: slots 1 and 4 (full-backs out of possession) are DM in possession; slot 5 is a real DM
    expect(ids('2-3-5', '4-1-4-1', 1, 'ip')).toContain('ifb');
    expect(ids('2-3-5', '4-1-4-1', 4, 'ip')).toContain('ifb');
    expect(ids('2-3-5', '4-1-4-1', 5, 'ip')).not.toContain('ifb');
  });

  it('shadow striker is for attacking midfielders; second striker only with two strikers', () => {
    expect(ids('4-2-3-1', '4-2-3-1', 9, 'ip')).toContain('ss');
    expect(ids('4-2-3-1', '4-2-3-1', 10, 'ip')).not.toContain('ss');
    expect(ids('4-2-3-1', '4-2-3-1', 10, 'ip')).not.toContain('second-st');
    expect(ids('4-4-2', '4-4-2', 9, 'ip')).toContain('second-st');
    expect(ids('3-5-2', '5-4-1', 8, 'ip')).toContain('second-st');
  });

  it('inside forwards, wide playmakers and false nines stay in their positions', () => {
    const am = ids('4-2-3-1', '4-2-3-1', 9, 'ip');
    for (const id of ['if', 'wp', 'f9']) expect(am).not.toContain(id);
  });

  it('overlapping centre-back only on the outside of a back three; a lone striker stays high rather than wide', () => {
    expect(ids('4-3-3', '4-3-3', 2, 'ip')).not.toContain('ocb');
    expect(ids('3-4-3', '3-4-3', 2, 'ip')).toContain('ocb');
    expect(ids('3-4-3', '3-4-3', 9, 'ip')).not.toContain('ocb');
    expect(ids('4-3-3', '4-3-3', 10, 'oop')).toContain('stays-high');
    expect(ids('4-3-3', '4-3-3', 10, 'oop')).not.toContain('wide-outlet');
  });

  it('every slot of every shape pair has at least one role on each side', () => {
    for (const ip of ['4-3-3', '4-2-3-1', '3-2-5', '2-3-5', '3-2-4-1', '4-4-2']) for (const oop of ['4-4-2', '4-3-3', '4-2-3-1', '4-1-4-1']) {
      for (let i = 0; i < 11; i++) { expect(ids(ip, oop, i, 'ip').length).toBeGreaterThan(0); expect(ids(ip, oop, i, 'oop').length).toBeGreaterThan(0); }
    }
    for (const ip of ['3-4-3', '3-2-5b', '4-2-3-1b', '3-5-2']) for (const oop of ['5-4-1', '3-4-3']) {
      for (let i = 0; i < 11; i++) { expect(ids(ip, oop, i, 'ip').length).toBeGreaterThan(0); expect(ids(ip, oop, i, 'oop').length).toBeGreaterThan(0); }
    }
  });
});
