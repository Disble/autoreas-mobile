import type { SQLiteDatabase } from 'expo-sqlite';
import { runCoordinatedForegroundSyncCycle } from '../../../../src/features/sync/sync-facade.helpers';
import { resetSyncConnectionStore } from '../../../../src/features/sync/sync-connection-store';
import { syncPendingOperations } from '../../../../src/features/sync/reconcile.helpers';
import {
  recordSyncAttemptFailed,
  recordSyncAttemptStarted,
  recordSyncAttemptSucceeded,
} from '../../../../src/features/sync/sync-runtime-status.helpers';
import { recordForegroundSyncAttempt } from '../../../../src/features/sync/sync-attempt-diary.helpers';

jest.mock('../../../../src/features/sync/reconcile.helpers', () => ({
  syncPendingOperations: jest.fn(),
}));

jest.mock('../../../../src/features/sync/sync-runtime-status.helpers', () => ({
  recordSyncAttemptFailed: jest.fn(),
  recordSyncAttemptStarted: jest.fn(),
  recordSyncAttemptSucceeded: jest.fn(),
}));

jest.mock('../../../../src/features/sync/sync-attempt-diary.helpers', () => ({
  recordForegroundSyncAttempt: jest.fn().mockResolvedValue(undefined),
}));

/** A dummy `SQLiteDatabase` handle: every dependency that would read it is faked above. */
const RAW_DB = { id: 'raw-db' } as unknown as SQLiteDatabase;

describe('runCoordinatedForegroundSyncCycle attempt bookkeeping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSyncConnectionStore();
    (recordSyncAttemptStarted as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptSucceeded as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptFailed as jest.Mock).mockResolvedValue(undefined);
  });

  it('records the attempt start and its success with nothing but the database and the instant', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({
      syncedCount: 1,
      hasMorePending: false,
    });

    await runCoordinatedForegroundSyncCycle({
      rawDb: RAW_DB,
      source: 'manual',
    });

    expect(recordSyncAttemptStarted).toHaveBeenCalledWith(RAW_DB, expect.any(Number));
    expect(recordSyncAttemptSucceeded).toHaveBeenCalledWith(RAW_DB, expect.any(Number));
    expect(recordSyncAttemptFailed).not.toHaveBeenCalled();
  });
});

describe('runCoordinatedForegroundSyncCycle pull after a delivered rating (L12)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSyncConnectionStore();
    (recordSyncAttemptStarted as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptSucceeded as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptFailed as jest.Mock).mockResolvedValue(undefined);
  });

  it('runs one more outbox pass when the bridge accepted a rating, so its grade lands in this cycle', async () => {
    (syncPendingOperations as jest.Mock)
      .mockResolvedValueOnce({ syncedCount: 1, hasMorePending: false, ratingDelivered: true })
      .mockResolvedValueOnce({ syncedCount: 0, hasMorePending: false, ratingDelivered: false });

    await expect(runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'local_mutation' })).resolves.toBe(1);

    expect(syncPendingOperations).toHaveBeenCalledTimes(2);
    expect(recordSyncAttemptSucceeded).toHaveBeenCalledTimes(1);
  });

  it('runs a single pass when no rating was delivered', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({
      syncedCount: 0, hasMorePending: false, ratingDelivered: false,
    });

    await runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'local_mutation' });

    expect(syncPendingOperations).toHaveBeenCalledTimes(1);
  });

  it('never fails the cycle when the pull after a delivered rating fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    (syncPendingOperations as jest.Mock)
      .mockResolvedValueOnce({ syncedCount: 1, hasMorePending: false, ratingDelivered: true })
      .mockRejectedValueOnce(new Error('bridge gone'));

    await expect(runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'local_mutation' })).resolves.toBe(1);

    expect(recordSyncAttemptSucceeded).toHaveBeenCalledTimes(1);
    expect(recordSyncAttemptFailed).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('pull after a delivered rating failed'), expect.any(Error));
    warn.mockRestore();
  });
});

describe('runCoordinatedForegroundSyncCycle request ids (S4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSyncConnectionStore();
    (recordSyncAttemptStarted as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptSucceeded as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptFailed as jest.Mock).mockResolvedValue(undefined);
  });

  it('hands the sends and the pull after a delivered rating one shared sequence', async () => {
    (syncPendingOperations as jest.Mock)
      .mockResolvedValueOnce({ syncedCount: 1, hasMorePending: false, ratingDelivered: true })
      .mockResolvedValueOnce({ syncedCount: 0, hasMorePending: false, ratingDelivered: false });

    await runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'local_mutation' });

    const [sendsSequence, pullSequence] = (syncPendingOperations as jest.Mock).mock.calls.map((call) => call[1]);
    expect(sendsSequence).toEqual(expect.objectContaining({ cycleId: expect.any(String) }));
    expect(pullSequence).toBe(sendsSequence);
  });

  it('starts a new sequence for every cycle', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({
      syncedCount: 0, hasMorePending: false, ratingDelivered: false,
    });
    const input = { rawDb: RAW_DB, source: 'manual' as const };

    await runCoordinatedForegroundSyncCycle(input);
    await runCoordinatedForegroundSyncCycle(input);

    const [first, second] = (syncPendingOperations as jest.Mock).mock.calls.map((call) => call[1].cycleId);
    expect(second).not.toBe(first);
  });
});

describe('runCoordinatedForegroundSyncCycle sync diary (mobile-report-kinds T2)', () => {
  let dateNowSpy: jest.SpyInstance | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    resetSyncConnectionStore();
    (recordSyncAttemptStarted as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptSucceeded as jest.Mock).mockResolvedValue(undefined);
    (recordSyncAttemptFailed as jest.Mock).mockResolvedValue(undefined);
    (recordForegroundSyncAttempt as jest.Mock).mockResolvedValue(undefined);
    // The first clock read starts the attempt; every later one ends it 450 ms after.
    dateNowSpy = jest.spyOn(Date, 'now').mockReturnValueOnce(1_000).mockReturnValue(1_450);
  });

  afterEach(() => {
    dateNowSpy?.mockRestore();
  });

  it('counts a settled attempt once as closed, with its source and measured duration', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({ syncedCount: 2, hasMorePending: false });

    await expect(runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'app_active' })).resolves.toBe(2);

    expect(recordForegroundSyncAttempt).toHaveBeenCalledTimes(1);
    expect(recordForegroundSyncAttempt).toHaveBeenCalledWith({
      rawDb: RAW_DB,
      source: 'app_active',
      outcome: 'closed',
      durationMs: 450,
    });
  });

  it('counts an attempt that left work pending as closed too', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({ syncedCount: 1, hasMorePending: true });

    await expect(runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'manual' })).resolves.toBe(1);

    expect(recordForegroundSyncAttempt).toHaveBeenCalledTimes(1);
    expect(recordForegroundSyncAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'manual', outcome: 'closed', durationMs: 450 }),
    );
  });

  it('counts a failed attempt once as failed and still rethrows its own error', async () => {
    const failure = new Error('reconcile failed');
    (syncPendingOperations as jest.Mock).mockRejectedValue(failure);

    await expect(
      runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'ws_sync_required' }),
    ).rejects.toBe(failure);

    expect(recordForegroundSyncAttempt).toHaveBeenCalledTimes(1);
    expect(recordForegroundSyncAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'ws_sync_required', outcome: 'failed', durationMs: 450 }),
    );
  });

  it('never waits on the diary: a record that never settles leaves the result unchanged', async () => {
    (syncPendingOperations as jest.Mock).mockResolvedValue({ syncedCount: 3, hasMorePending: false });
    (recordForegroundSyncAttempt as jest.Mock).mockReturnValue(new Promise<never>(() => undefined));

    await expect(runCoordinatedForegroundSyncCycle({ rawDb: RAW_DB, source: 'manual' })).resolves.toBe(3);
  });
});
