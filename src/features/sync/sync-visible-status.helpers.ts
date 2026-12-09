import {
  SYNC_VISIBLE_STATUS_DAY_MS,
  SYNC_VISIBLE_STATUS_HOUR_MS,
  SYNC_VISIBLE_STATUS_MINUTE_MS,
  SYNC_VISIBLE_STATUS_STALE_WARNING_HOURS,
} from './sync-visible-status.constants';
import type { SyncVisibleStatus, SyncVisibleStatusFacts } from './sync-visible-status.types';

/**
 * Resolves whether a manual sync attempt has a real chance to start right now.
 * The gate centralizes the shared transport prerequisites so screens can disable affordances consistently.
 */
export function isManualSyncAvailableNow(facts: SyncVisibleStatusFacts): boolean {
  if (facts.isDeviceOnline === false) {
    return false;
  }

  if (facts.isBridgeConfigured === false) {
    return false;
  }

  if (facts.connectionStatus === 'syncing') {
    return false;
  }

  return true;
}

/**
 * Builds "N cambio(s) guardado(s)" with singular wording when exactly one change is waiting.
 */
function buildSavedChangesPhrase(pendingOpsCount: number): string {
  if (pendingOpsCount === 1) {
    return '1 cambio guardado';
  }

  return `${pendingOpsCount} cambios guardados`;
}

/**
 * Builds the future "se enviará(n)" verb so it agrees with the number of pending changes.
 */
function buildWillBeSentVerb(pendingOpsCount: number): string {
  return pendingOpsCount === 1 ? 'Se enviará' : 'Se enviarán';
}

/**
 * Computes the milliseconds elapsed since the last successful sync, or null when it never happened.
 * Non-positive elapsed times are clamped to zero so in-flight or clock-skewed syncs read as "just now".
 */
function getElapsedSinceLastSync(lastSyncAt: number | null, now: Date): number | null {
  if (lastSyncAt === null) {
    return null;
  }

  return Math.max(0, now.getTime() - lastSyncAt);
}

/**
 * Formats the human-readable recency of the last sync, or null when there is no previous sync.
 * Scales from "hace un momento" through minutes, hours, and whole days, and is shared so every
 * screen that mentions the last sync words it the same way.
 */
export function formatLastSyncRecency(lastSyncAt: number | null, now: Date): string | null {
  const elapsedMilliseconds = getElapsedSinceLastSync(lastSyncAt, now);

  if (elapsedMilliseconds === null) {
    return null;
  }

  const minutesSinceLastSync = Math.floor(elapsedMilliseconds / SYNC_VISIBLE_STATUS_MINUTE_MS);
  if (minutesSinceLastSync < 1) {
    return 'hace un momento';
  }

  if (minutesSinceLastSync < 60) {
    return `hace ${minutesSinceLastSync} min`;
  }

  const hoursSinceLastSync = Math.floor(minutesSinceLastSync / 60);
  if (hoursSinceLastSync < 24) {
    return hoursSinceLastSync === 1 ? 'hace 1 h' : `hace ${hoursSinceLastSync} h`;
  }

  const daysSinceLastSync = Math.floor(hoursSinceLastSync / 24);

  return daysSinceLastSync === 1 ? 'hace 1 día' : `hace ${daysSinceLastSync} días`;
}

/**
 * Tells whether the latest exchange reached the bridge (ADR 009 R-9): a cycle that fully succeeded
 * (`online`), or the facade's `reachable`. Only then may the status stop waiting for the bridge.
 */
function isBridgeKnownReachable(facts: SyncVisibleStatusFacts): boolean {
  return facts.connectionStatus === 'online' || facts.connectionStatus === 'reachable';
}

/**
 * Derives the visible status when nothing is waiting to be sent.
 * Every variant is neutral: a PC that is off or a device without Wi-Fi is the normal state of a local-first app.
 */
function deriveNoPendingSyncStatus(facts: SyncVisibleStatusFacts, now: Date): SyncVisibleStatus {
  if (facts.isBridgeConfigured === false) {
    return {
      chipLabel: 'Modo local',
      kind: 'local',
      description:
        'La app funciona igual con tu catálogo en este dispositivo. Empareja con Bridge para tener una copia allí.',
      title: 'Bridge sin emparejar',
      tone: 'default',
    };
  }

  if (facts.isDeviceOnline === false) {
    return {
      chipLabel: 'Sin Wi-Fi',
      kind: 'offline',
      description: 'Tu catálogo sigue disponible en este dispositivo.',
      title: 'Sin Wi-Fi',
      tone: 'default',
    };
  }

  const lastSyncRecency = formatLastSyncRecency(facts.lastSyncAt, now);
  let description = 'Bridge todavía no respondió.';

  if (lastSyncRecency) {
    description = `Último sync ${lastSyncRecency}.`;
  } else if (isBridgeKnownReachable(facts)) {
    description = 'El Bridge está conectado.';
  }

  return {
    chipLabel: 'Nada por enviar',
    kind: 'idle',
    description,
    title: 'Nada por enviar',
    tone: 'default',
  };
}

/**
 * Derives the warning shown once a pending backlog has waited at least the stale threshold.
 * The copy asks whether the PC is on instead of implying that anything was lost.
 */
function deriveStaleBacklogStatus(pendingOpsCount: number, elapsedMilliseconds: number): SyncVisibleStatus {
  const daysSinceLastSync = Math.floor(elapsedMilliseconds / SYNC_VISIBLE_STATUS_DAY_MS);
  const backlogPhrase =
    pendingOpsCount === 1
      ? 'Tu cambio sigue guardado en este dispositivo, pero Bridge no lo ha recibido.'
      : `Tus ${pendingOpsCount} cambios siguen guardados en este dispositivo, pero Bridge no los ha recibido.`;

  return {
    chipLabel: 'Esperando a Bridge',
    kind: 'stale',
    description: `${backlogPhrase} ¿Bridge está abierto y en la misma red?`,
    title: `Hace ${daysSinceLastSync} días que no hay sync`,
    tone: 'warning',
  };
}

/**
 * Derives the visible status when changes are waiting to be sent.
 * Waiting stays neutral until the stale threshold, and never escalates past `warning`.
 */
function derivePendingSyncStatus(facts: SyncVisibleStatusFacts, now: Date): SyncVisibleStatus {
  const { pendingOpsCount } = facts;
  const savedChanges = buildSavedChangesPhrase(pendingOpsCount);
  const willBeSent = buildWillBeSentVerb(pendingOpsCount);

  if (facts.isBridgeConfigured === false) {
    return {
      chipLabel: 'Modo local',
      kind: 'local',
      description: 'Empareja con Bridge para tener una copia allí.',
      title: `${savedChanges} en este dispositivo`,
      tone: 'default',
    };
  }

  if (facts.isDeviceOnline === false) {
    return {
      chipLabel: 'Sin Wi-Fi',
      kind: 'offline',
      description: `Tienes ${savedChanges} en este dispositivo. ${willBeSent} cuando vuelvas a conectarte.`,
      title: 'Sin Wi-Fi',
      tone: 'default',
    };
  }

  // A reachable bridge is not one to wait for (ADR 009 R-9), however old the last full sync is:
  // the changes leave with the next cycle.
  if (isBridgeKnownReachable(facts)) {
    return {
      chipLabel: 'Por enviar',
      kind: 'queued',
      description: `Tienes ${savedChanges} en este dispositivo. ${willBeSent} en el próximo sync.`,
      title: 'Bridge conectado',
      tone: 'default',
    };
  }

  const elapsedMilliseconds = getElapsedSinceLastSync(facts.lastSyncAt, now);
  if (
    elapsedMilliseconds !== null &&
    elapsedMilliseconds >= SYNC_VISIBLE_STATUS_STALE_WARNING_HOURS * SYNC_VISIBLE_STATUS_HOUR_MS
  ) {
    return deriveStaleBacklogStatus(pendingOpsCount, elapsedMilliseconds);
  }

  return {
    chipLabel: 'Esperando a Bridge',
    kind: 'waiting',
    description: `Tienes ${savedChanges} en este dispositivo. ${willBeSent} ${
      pendingOpsCount === 1 ? 'solo' : 'solos'
    } cuando Bridge esté disponible.`,
    title: 'Esperando a Bridge',
    tone: 'default',
  };
}

/**
 * Derives the shared local-first sync status copy used across screens.
 * Tone ladder: neutral while the PC is off or the device is offline, `warning` only for a backlog
 * stale for 72 h, and `danger` only when the PC answered and rejected the sync.
 */
export function deriveVisibleSyncStatus(
  facts: SyncVisibleStatusFacts,
  now: Date,
): SyncVisibleStatus {
  if (facts.connectionStatus === 'syncing') {
    return {
      chipLabel: 'Sincronizando',
      kind: 'syncing',
      description: 'Enviando tus cambios a Bridge.',
      title: 'Sincronizando',
      tone: 'accent',
    };
  }

  if (facts.connectionStatus === 'online' && facts.pendingOpsCount === 0) {
    const lastSyncRecency = formatLastSyncRecency(facts.lastSyncAt, now);

    return {
      chipLabel: 'Al día',
      kind: 'synced',
      description: lastSyncRecency
        ? `Último sync ${lastSyncRecency}.`
        : 'Todo lo que cambiaste ya está en Bridge.',
      title: 'Al día',
      tone: 'success',
    };
  }

  if (facts.connectionStatus === 'sync_error') {
    return {
      chipLabel: 'Envío rechazado',
      kind: 'rejected',
      description:
        'Bridge respondió, pero rechazó el envío. Tus cambios siguen guardados en este dispositivo.',
      title: 'Bridge no aceptó tus cambios',
      tone: 'danger',
    };
  }

  if (facts.pendingOpsCount === 0) {
    return deriveNoPendingSyncStatus(facts, now);
  }

  return derivePendingSyncStatus(facts, now);
}
