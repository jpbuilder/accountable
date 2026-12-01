import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, applyTheme, readTheme, saveTheme, setTheme, useTheme } from './theme';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

function blockStorage() {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
}

describe('readTheme (R25)', () => {
  it('is light when nothing is saved', () => {
    expect(readTheme()).toBe('light');
  });

  it('is light for an unknown value', () => {
    localStorage.setItem(THEME_KEY, 'sepia');
    expect(readTheme()).toBe('light');
  });

  it('is dark when dark is saved', () => {
    localStorage.setItem('accountable-theme', 'dark');
    expect(readTheme()).toBe('dark');
  });

  it('is light when localStorage cannot be read', () => {
    blockStorage();
    expect(readTheme()).toBe('light');
  });
});

describe('saveTheme (R25)', () => {
  it('writes the choice under accountable-theme', () => {
    saveTheme('dark');
    expect(localStorage.getItem('accountable-theme')).toBe('dark');
    saveTheme('light');
    expect(localStorage.getItem('accountable-theme')).toBe('light');
  });

  it('does not throw when localStorage cannot be written', () => {
    blockStorage();
    expect(() => saveTheme('dark')).not.toThrow();
  });
});

describe('applyTheme (R25)', () => {
  it('sets data-theme="dark" on <html>, and removes it for light', () => {
    applyTheme('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    applyTheme('light');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });
});

describe('useTheme (R25)', () => {
  it('starts from the mode on screen', () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe('dark');
  });

  it('renders its users again when the theme changes', () => {
    const renders = vi.fn();
    const { result } = renderHook(() => {
      renders();
      return useTheme();
    });
    expect(result.current).toBe('light');
    act(() => setTheme('dark'));
    expect(result.current).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    act(() => setTheme('light'));
    expect(result.current).toBe('light');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(renders).toHaveBeenCalledTimes(3);
  });

  it('still changes the mode when localStorage is blocked', () => {
    blockStorage();
    const { result } = renderHook(() => useTheme());
    act(() => setTheme('dark'));
    expect(result.current).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});
