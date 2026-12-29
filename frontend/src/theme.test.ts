import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let theme: typeof import('./theme');

/** The module as it is when the page opens with `saved` in localStorage. */
async function openPage(saved?: string) {
  if (saved !== undefined) localStorage.setItem('accountable-theme', saved);
  vi.resetModules();
  theme = await import('./theme');
}

beforeEach(() => openPage());

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

function blockStorage() {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
}

/** A device whose light or dark setting the test can change. */
function stubDevice(dark: boolean) {
  const media = Object.assign(new EventTarget(), { matches: dark });
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-color-scheme: dark)');
    return media;
  });
  return (nowDark: boolean) => {
    media.matches = nowDark;
    media.dispatchEvent(new Event('change'));
  };
}

const shown = () => document.documentElement.getAttribute('data-theme') ?? 'light';

describe('readTheme (R25)', () => {
  it('is light when nothing is saved', () => {
    expect(theme.readTheme()).toBe('light');
  });

  it('is light for an unknown value', () => {
    localStorage.setItem(theme.THEME_KEY, 'sepia');
    expect(theme.readTheme()).toBe('light');
  });

  it.each(['light', 'dark', 'system'])('is %s when that is saved', (saved) => {
    localStorage.setItem('accountable-theme', saved);
    expect(theme.readTheme()).toBe(saved);
  });

  it('is light when localStorage cannot be read', () => {
    blockStorage();
    expect(theme.readTheme()).toBe('light');
  });
});

describe('saveTheme (R25)', () => {
  it.each(['light', 'dark', 'system'] as const)('writes %s under accountable-theme', (choice) => {
    theme.saveTheme(choice);
    expect(localStorage.getItem('accountable-theme')).toBe(choice);
  });

  it('does not throw when localStorage cannot be written', () => {
    blockStorage();
    expect(() => theme.saveTheme('dark')).not.toThrow();
  });
});

describe('applyTheme (R25)', () => {
  it('sets data-theme="dark" on <html>, and removes it for light', () => {
    theme.applyTheme('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    theme.applyTheme('light');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('takes the device’s setting for System', () => {
    stubDevice(true);
    theme.applyTheme('system');
    expect(shown()).toBe('dark');
    stubDevice(false);
    theme.applyTheme('system');
    expect(shown()).toBe('light');
  });
});

describe('useTheme and useThemeChoice (R25)', () => {
  it('start from the mode on screen and the saved choice', async () => {
    await openPage('system');
    document.documentElement.setAttribute('data-theme', 'dark');
    expect(renderHook(() => theme.useTheme()).result.current).toBe('dark');
    expect(renderHook(() => theme.useThemeChoice()).result.current).toBe('system');
  });

  it('renders its users again when the theme changes', () => {
    const renders = vi.fn();
    const { result } = renderHook(() => {
      renders();
      return theme.useTheme();
    });
    expect(result.current).toBe('light');
    act(() => theme.setTheme('dark'));
    expect(result.current).toBe('dark');
    expect(localStorage.getItem(theme.THEME_KEY)).toBe('dark');
    act(() => theme.setTheme('light'));
    expect(result.current).toBe('light');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(renders).toHaveBeenCalledTimes(3);
  });

  it('gives light or dark for System, never "system"', () => {
    stubDevice(true);
    const { result } = renderHook(() => [theme.useTheme(), theme.useThemeChoice()]);
    act(() => theme.setTheme('system'));
    expect(result.current).toEqual(['dark', 'system']);
  });
});

describe('a device that changes while the app is open (R25)', () => {
  it('is followed with System', () => {
    const changeDevice = stubDevice(false);
    theme.followDevice();
    theme.setTheme('system');
    const { result } = renderHook(() => theme.useTheme());
    expect(result.current).toBe('light');
    act(() => changeDevice(true));
    expect(result.current).toBe('dark');
    expect(shown()).toBe('dark');
    act(() => changeDevice(false));
    expect(result.current).toBe('light');
    expect(localStorage.getItem(theme.THEME_KEY)).toBe('system');
  });

  it('is followed when System was saved on an earlier visit', async () => {
    const changeDevice = stubDevice(false);
    await openPage('system');
    theme.followDevice();
    changeDevice(true);
    expect(shown()).toBe('dark');
  });

  it.each(['light', 'dark'] as const)('is ignored with %s', (choice) => {
    const changeDevice = stubDevice(false);
    theme.followDevice();
    theme.setTheme(choice);
    changeDevice(true);
    expect(shown()).toBe(choice);
    changeDevice(false);
    expect(shown()).toBe(choice);
  });
});

describe('a localStorage that fails (R25)', () => {
  it('still changes the mode and keeps the choice, and System still follows the device', async () => {
    blockStorage();
    await openPage();
    const changeDevice = stubDevice(false);
    theme.followDevice();
    const { result } = renderHook(() => [theme.useTheme(), theme.useThemeChoice()]);
    act(() => theme.setTheme('dark'));
    expect(result.current).toEqual(['dark', 'dark']);
    act(() => theme.setTheme('system'));
    expect(result.current).toEqual(['light', 'system']);
    act(() => changeDevice(true));
    expect(result.current).toEqual(['dark', 'system']);
  });
});

describe('the script in index.html (R25)', () => {
  // Vitest runs from the frontend folder.
  const html = readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  const run = new Function(script) as () => void;

  it.each([null, 'sepia', 'light', 'dark', 'system'])(
    'opens in the mode theme.ts gives when %s is saved',
    (saved) => {
      for (const deviceIsDark of [false, true]) {
        stubDevice(deviceIsDark);
        localStorage.clear();
        if (saved) localStorage.setItem('accountable-theme', saved);
        document.documentElement.removeAttribute('data-theme');
        run();
        const opened = shown();
        theme.applyTheme(theme.readTheme());
        expect(opened).toBe(shown());
        expect(opened === 'dark').toBe(saved === 'dark' || (saved === 'system' && deviceIsDark));
      }
    },
  );

  it('opens light when localStorage cannot be read', () => {
    stubDevice(true);
    blockStorage();
    expect(run).not.toThrow();
    expect(shown()).toBe('light');
  });
});
