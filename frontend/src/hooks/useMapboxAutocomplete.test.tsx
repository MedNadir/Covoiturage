import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMapboxAutocomplete } from './useMapboxAutocomplete';

const { suggestMock } = vi.hoisted(() => ({
  suggestMock: vi.fn(),
}));

vi.mock('../lib/api/geocoding.api', () => ({
  geocodingApi: {
    suggest: suggestMock,
  },
}));

describe('useMapboxAutocomplete', () => {
  beforeEach(() => {
    suggestMock.mockReset();
  });

  it('ne declenche pas l API quand la saisie est plus courte que minChars', async () => {
    const { result } = renderHook(() =>
      useMapboxAutocomplete({ query: 'o', minChars: 2, debounceMs: 1 }),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(suggestMock).not.toHaveBeenCalled();
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('retourne les suggestions apres debounce', async () => {
    suggestMock.mockResolvedValueOnce([
      { label: 'Orleans, ON', latitude: 45.45, longitude: -75.52 },
    ]);

    const { result } = renderHook(() =>
      useMapboxAutocomplete({ query: 'orleans', debounceMs: 1 }),
    );

    await waitFor(() => {
      expect(suggestMock).toHaveBeenCalledWith('orleans');
      expect(result.current.isLoading).toBe(false);
      expect(result.current.suggestions).toHaveLength(1);
    });

    expect(result.current.error).toBeNull();
  });

  it('utilise un fallback local quand l API renvoie une liste vide', async () => {
    suggestMock.mockResolvedValueOnce([]);

    const { result } = renderHook(() =>
      useMapboxAutocomplete({ query: 'orleans', debounceMs: 1 }),
    );

    await waitFor(() => {
      expect(suggestMock).toHaveBeenCalledWith('orleans');
      expect(result.current.isLoading).toBe(false);
      expect(result.current.suggestions.length).toBeGreaterThan(0);
    });

    expect(result.current.suggestions[0].label.toLowerCase()).toContain('orleans');
    expect(result.current.error).toBeNull();
  });

  it('utilise aussi le fallback local quand l API echoue', async () => {
    suggestMock.mockRejectedValueOnce(new Error('network'));

    const { result } = renderHook(() =>
      useMapboxAutocomplete({ query: 'orleans', debounceMs: 1 }),
    );

    await waitFor(() => {
      expect(suggestMock).toHaveBeenCalledWith('orleans');
      expect(result.current.isLoading).toBe(false);
      expect(result.current.suggestions.length).toBeGreaterThan(0);
    });

    expect(result.current.error).toBeNull();
  });

  it('expose un message d erreur stable si l API echoue', async () => {
    suggestMock.mockRejectedValueOnce(new Error('network'));

    const { result } = renderHook(() =>
      useMapboxAutocomplete({ query: 'adresse introuvable xyz', debounceMs: 1 }),
    );

    await waitFor(() => {
      expect(suggestMock).toHaveBeenCalledWith('adresse introuvable xyz');
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBe(
        'Impossible de charger les suggestions pour le moment.',
      );
    });

    expect(result.current.suggestions).toEqual([]);
  });
});
