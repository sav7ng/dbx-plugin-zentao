import { describe, expect, it } from 'vitest';
import { resolveInitialConnection } from './connectionSelection';

describe('resolveInitialConnection', () => {
  it('returns empty when no connections exist', () => {
    expect(resolveInitialConnection([], 'c1')).toEqual({ mode: 'empty' });
  });

  it('prefers matching lastConnectionId when multiple are connected', () => {
    const conns = [
      { id: 'c1', name: 'A', connected: true },
      { id: 'c2', name: 'B', connected: true },
    ];
    expect(resolveInitialConnection(conns, 'c2')).toEqual({
      mode: 'ready',
      target: conns[1],
    });
  });

  it('falls back to first connected instance when lastConnectionId is not online', () => {
    const conns = [
      { id: 'c1', name: 'A', connected: false },
      { id: 'c2', name: 'B', connected: true },
      { id: 'c3', name: 'C', connected: true },
    ];
    expect(resolveInitialConnection(conns, 'c1')).toEqual({
      mode: 'ready',
      target: conns[1],
    });
  });

  it('auto-connects when only one disconnected connection exists', () => {
    const conns = [{ id: 'c1', name: 'Only', connected: false }];
    expect(resolveInitialConnection(conns, null)).toEqual({
      mode: 'auto-connect',
      target: conns[0],
    });
  });

  it('auto-connects matching lastConnectionId when all connections are offline', () => {
    const conns = [
      { id: 'c1', name: 'A', connected: false },
      { id: 'c2', name: 'B', connected: false },
    ];
    expect(resolveInitialConnection(conns, 'c2')).toEqual({
      mode: 'auto-connect',
      target: conns[1],
    });
  });

  it('prompts user to choose when multiple offline connections have no matching history', () => {
    const conns = [
      { id: 'c1', name: 'A', connected: false },
      { id: 'c2', name: 'B', connected: false },
    ];
    expect(resolveInitialConnection(conns, 'missing')).toEqual({ mode: 'choose' });
  });
});
