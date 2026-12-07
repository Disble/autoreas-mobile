import { act, renderHook } from '@testing-library/react-native';
import { BridgeUnreachableError } from '../../../../src/infrastructure/api/bridge-client/bridge-client.errors';
import * as nativeRuntime from '../../../../src/infrastructure/db/native-runtime/native-runtime.helpers';
import { loadAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-load.helpers';
import { refreshAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-refresh.helpers';
import { resetAnimeCoversRuntimeForTests } from '../../../../src/features/anime-covers/anime-covers-runtime.helpers';
import { markNextAnimeCoversRefreshForced } from '../../../../src/features/anime-covers/anime-covers-force.helpers';
import { useAnimeCoversRuntime } from '../../../../src/features/anime-covers/ui/AnimeCoversRuntime/use-anime-covers-runtime';
import {
  beginSyncConnectionAttempt,
  markSyncConnectionFailed,
  markSyncConnectionSucceeded,
  resetSyncConnectionStore,
} from '../../../../src/features/sync/sync-connection-store';

jest.mock('../../../../src/features/anime-covers/anime-covers-load.helpers', () => ({
  loadAnimeCovers: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../../src/features/anime-covers/anime-covers-refresh.helpers', () => ({
  refreshAnimeCovers: jest.fn().mockResolvedValue({ outcome: 'completed' }),
}));
jest.mock('../../../../src/infrastructure/db/native-runtime/native-runtime.helpers', () => ({
  useOptionalSQLiteContext: jest.fn(),
}));

/** The database handle the mounted hook receives. */
const RAW_DB = { name: 'raw-db' };

/** Publishes a settled cycle that reached the Bridge at `at`. */
function publishReached(at: number): void {
  markSyncConnectionSucceeded(beginSyncConnectionAttempt(), at);
}

/** Publishes a cycle that failed because the Bridge could not be reached. */
function publishUnreachable(): void {
  markSyncConnectionFailed(
    beginSyncConnectionAttempt(),
    new BridgeUnreachableError('http://bridge', new Error('down')),
  );
}

describe('useAnimeCoversRuntime', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSyncConnectionStore();
    resetAnimeCoversRuntimeForTests();
    (nativeRuntime.useOptionalSQLiteContext as jest.Mock).mockReturnValue(RAW_DB);
  });

  it('loads once the database is available, and does not load without it', () => {
    (nativeRuntime.useOptionalSQLiteContext as jest.Mock).mockReturnValue(null);

    const { rerender } = renderHook(() => useAnimeCoversRuntime());

    expect(loadAnimeCovers).not.toHaveBeenCalled();

    (nativeRuntime.useOptionalSQLiteContext as jest.Mock).mockReturnValue(RAW_DB);
    rerender({});

    expect(loadAnimeCovers).toHaveBeenCalledTimes(1);
  });

  it('loads exactly once per process, however many times the runtime mounts again', () => {
    const first = renderHook(() => useAnimeCoversRuntime());

    first.unmount();
    renderHook(() => useAnimeCoversRuntime());
    renderHook(() => useAnimeCoversRuntime());

    expect(loadAnimeCovers).toHaveBeenCalledTimes(1);
  });

  it('starts one unforced refresh for each new contact that reached the Bridge', () => {
    renderHook(() => useAnimeCoversRuntime());

    act(() => publishReached(1000));
    act(() => publishReached(2000));

    expect(refreshAnimeCovers).toHaveBeenCalledTimes(2);
    expect(refreshAnimeCovers).toHaveBeenNthCalledWith(1, RAW_DB, { force: false });
  });

  it('starts nothing when the contact did not reach the Bridge', () => {
    renderHook(() => useAnimeCoversRuntime());

    act(() => publishUnreachable());

    expect(refreshAnimeCovers).not.toHaveBeenCalled();
  });

  it('starts one refresh when the store notifies twice about the same contact', () => {
    renderHook(() => useAnimeCoversRuntime());

    act(() => publishReached(1000));
    // A change that keeps the same contact object (a new attempt beginning) notifies subscribers again.
    act(() => {
      beginSyncConnectionAttempt();
    });

    expect(refreshAnimeCovers).toHaveBeenCalledTimes(1);
  });

  it('refreshes for a contact that was already published before the hook mounted', () => {
    publishReached(500);

    renderHook(() => useAnimeCoversRuntime());

    expect(refreshAnimeCovers).toHaveBeenCalledTimes(1);
  });

  it('forces the refresh that follows a manual sync, once', () => {
    renderHook(() => useAnimeCoversRuntime());

    act(() => {
      markNextAnimeCoversRefreshForced(Date.now() - 10);
      publishReached(Date.now());
    });
    act(() => publishReached(Date.now() + 5));

    expect(refreshAnimeCovers).toHaveBeenNthCalledWith(1, RAW_DB, { force: true });
    expect(refreshAnimeCovers).toHaveBeenNthCalledWith(2, RAW_DB, { force: false });
  });

  it('does not force a refresh when the manual sync never reached the Bridge before the mark expired', () => {
    renderHook(() => useAnimeCoversRuntime());

    act(() => {
      markNextAnimeCoversRefreshForced(Date.now() - 60 * 60 * 1000);
      publishReached(Date.now());
    });

    expect(refreshAnimeCovers).toHaveBeenCalledWith(RAW_DB, { force: false });
  });

  it('stops listening when it unmounts', () => {
    const { unmount } = renderHook(() => useAnimeCoversRuntime());

    unmount();
    act(() => publishReached(1000));

    expect(refreshAnimeCovers).not.toHaveBeenCalled();
  });
});
