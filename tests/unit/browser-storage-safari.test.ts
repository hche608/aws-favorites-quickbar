/**
 * Unit tests for Safari storage routing in src/browser-storage.ts
 * Verifies that storage.sync routes to storage.local when running in Safari.
 */

import { storage, isSafari } from '../../src/browser-api';
import { STORAGE_DEFAULTS } from '../../src/types';
import { setupFirefoxMocks, clearAllBrowserMocks } from '../helpers/mocks';

const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('Safari Storage Routing', () => {
  const originalUserAgent = navigator.userAgent;

  function setUserAgent(ua: string): void {
    Object.defineProperty(navigator, 'userAgent', {
      value: ua,
      configurable: true
    });
  }

  beforeEach(() => {
    clearAllBrowserMocks();
    setupFirefoxMocks();
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true
    });
    clearAllBrowserMocks();
  });

  it('detects Safari user agent accurately without matching Chrome or Firefox', () => {
    setUserAgent(SAFARI_UA);
    expect(isSafari()).toBe(true);

    setUserAgent(CHROME_UA);
    expect(isSafari()).toBe(false);

    setUserAgent(FIREFOX_UA);
    expect(isSafari()).toBe(false);
  });

  it('routes storage.sync get/set/remove/clear to browser.storage.local on Safari', async () => {
    setUserAgent(SAFARI_UA);

    await storage.sync.set({ userFavorites: ['ec2', 's3'], maxServices: 12 });
    expect(browser!.storage.local.set).toHaveBeenCalledWith({
      userFavorites: ['ec2', 's3'],
      maxServices: 12
    });
    expect(browser!.storage.sync.set).not.toHaveBeenCalled();

    const loaded = await storage.sync.get(['userFavorites', 'maxServices']);
    expect(browser!.storage.local.get).toHaveBeenCalledWith(['userFavorites', 'maxServices']);
    expect(browser!.storage.sync.get).not.toHaveBeenCalled();
    expect(loaded).toEqual({ userFavorites: ['ec2', 's3'], maxServices: 12 });

    await storage.sync.remove('maxServices');
    expect(browser!.storage.local.remove).toHaveBeenCalledWith('maxServices');
    expect(browser!.storage.sync.remove).not.toHaveBeenCalled();

    await storage.local.set({ cachedServices: [{ id: 'ec2' }], injectionStatus: 'success' });
    await storage.sync.clear();
    expect(browser!.storage.local.remove).toHaveBeenCalledWith(Object.keys(STORAGE_DEFAULTS));
    expect(browser!.storage.local.clear).not.toHaveBeenCalled();
    expect(browser!.storage.sync.clear).not.toHaveBeenCalled();
    expect(await storage.local.get(['cachedServices', 'injectionStatus'])).toEqual({
      cachedServices: [{ id: 'ec2' }],
      injectionStatus: 'success'
    });
  });

  it('continues using browser.storage.sync on Firefox', async () => {
    setUserAgent(FIREFOX_UA);

    await storage.sync.set({ visualMode: 'dark' });
    expect(browser!.storage.sync.set).toHaveBeenCalledWith({ visualMode: 'dark' });
    expect(browser!.storage.local.set).not.toHaveBeenCalled();
  });
});
