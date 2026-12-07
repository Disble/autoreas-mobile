import { act, renderHook } from '@testing-library/react-native';
import { useAnimeCoversStore } from '../../../../src/features/anime-covers/anime-covers-store.constants';
import { publishAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-publish.helpers';
import { useAnimeCover, useAnimeCoversStatus } from '../../../../src/features/anime-covers/use-anime-covers';

describe('publishAnimeCovers, useAnimeCover and useAnimeCoversStatus', () => {
  beforeEach(() => {
    useAnimeCoversStore.setState({ status: 'not_loaded', coverUriByAnimeId: {} });
  });

  it('starts as not loaded with no cover', () => {
    const cover = renderHook(() => useAnimeCover('a1'));
    const status = renderHook(() => useAnimeCoversStatus());

    expect(cover.result.current).toBeNull();
    expect(status.result.current).toBe('not_loaded');
  });

  it('returns the published cover of its own anime and the load status', () => {
    const cover = renderHook(() => useAnimeCover('a1'));
    const status = renderHook(() => useAnimeCoversStatus());

    act(() => {
      publishAnimeCovers({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg', a2: 'file:///covers/a2.jpg' } });
    });

    expect(cover.result.current).toBe('file:///covers/a1.jpg');
    expect(status.result.current).toBe('loaded');
  });

  it('keeps the map when it publishes `unavailable`', () => {
    publishAnimeCovers({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    publishAnimeCovers({ status: 'unavailable' });

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'unavailable',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' },
    });
  });

  it('does not re-render a card when another anime cover changes', () => {
    let renders = 0;

    renderHook(() => {
      renders += 1;
      return useAnimeCover('a1');
    });
    act(() => {
      publishAnimeCovers({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    });

    const rendersAfterFirstPublish = renders;

    act(() => {
      publishAnimeCovers({
        status: 'loaded',
        coverUriByAnimeId: { a1: 'file:///covers/a1.jpg', a2: 'file:///covers/a2.jpg' },
      });
    });

    expect(renders).toBe(rendersAfterFirstPublish);
  });
});
