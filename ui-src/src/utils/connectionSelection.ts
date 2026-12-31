import type { OwnedConnectionSummary } from '../bridge/dbx';

export const LAST_CONNECTION_STORAGE_KEY = 'global:lastConnectionId';

export type ConnectionResolution =
  | { mode: 'ready'; target: OwnedConnectionSummary }
  | { mode: 'auto-connect'; target: OwnedConnectionSummary }
  | { mode: 'choose' }
  | { mode: 'empty' };

export function resolveInitialConnection(
  connections: OwnedConnectionSummary[],
  lastConnectionId?: string | null,
): ConnectionResolution {
  if (!connections.length) return { mode: 'empty' };
  const normalizedLast = (lastConnectionId || '').trim();
  const connected = connections.filter((c) => c.connected);
  if (connected.length > 0) {
    const matchedOnline = normalizedLast
      ? connected.find((c) => c.id === normalizedLast)
      : undefined;
    return { mode: 'ready', target: matchedOnline ?? connected[0] };
  }
  if (connections.length === 1) {
    return { mode: 'auto-connect', target: connections[0] };
  }
  const matchedLast = normalizedLast
    ? connections.find((c) => c.id === normalizedLast)
    : undefined;
  if (matchedLast) {
    return { mode: 'auto-connect', target: matchedLast };
  }
  return { mode: 'choose' };
}
