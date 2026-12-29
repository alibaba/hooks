import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import useFavicon from '../index';

describe('useFavicon', () => {
  test('should set the favicon', () => {
    expect(document.querySelector("link[rel*='icon']")).toBeNull();
    renderHook(() => useFavicon('favicon.ico'));
    expect(document.querySelector("link[rel*='icon']")).not.toBeNull();
  });

  test('should support svg/png/ico/gif', () => {
    const { rerender } = renderHook((url: string) => useFavicon(url));
    const suffixes = ['svg', 'png', 'ico', 'gif'] as const;
    const imgTypeMap = {
      svg: 'image/svg+xml',
      ico: 'image/x-icon',
      gif: 'image/gif',
      png: 'image/png',
    } as const;
    suffixes.forEach((suffix) => {
      const url = `favicon.${suffix}`;
      rerender(url);
      const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement;
      expect(link.getAttribute('type')).toBe(imgTypeMap[suffix]);
      expect(link.getAttribute('href')).toBe(url);
      expect(link.getAttribute('rel')).toBe('shortcut icon');
    });
  });

  test.each(['?v=1', '#icon', '?fallback=other.gif#icon'])(
    'should infer the image type without the URL suffix %s',
    (suffix) => {
      const url = `favicon.svg${suffix}`;
      renderHook(() => useFavicon(url));
      const link = document.querySelector("link[rel*='icon']");
      expect(link?.getAttribute('type')).toBe('image/svg+xml');
      expect(link?.getAttribute('href')).toBe(url);
    },
  );

  test.each([
    ['favicon.ico', 'image/x-icon'],
    ['favicon.gif', 'image/gif'],
  ])('should resolve %s with a Turkish default locale', (url, type) => {
    const upper = String.prototype.toLocaleUpperCase;
    const localized = vi.spyOn(String.prototype, 'toLocaleUpperCase').mockImplementation(function (
      this: string,
      locales?: Intl.LocalesArgument,
    ) {
      return upper.call(this, locales ?? 'tr');
    });

    try {
      renderHook(() => useFavicon(url));
      expect(document.querySelector("link[rel*='icon']")?.getAttribute('type')).toBe(type);
    } finally {
      localized.mockRestore();
    }
  });
});
