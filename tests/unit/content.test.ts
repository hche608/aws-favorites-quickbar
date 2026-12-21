/**
 * Unit tests for content.ts
 *
 * content.ts auto-executes init() on import, so all dependencies must be mocked first.
 * We test the module's behavior through its side effects and message handler.
 */

// Mock all dependencies before importing
vi.mock('../../src/utils/dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/dom')>();
  return {
    ...actual,
    waitForDOMReady: vi.fn().mockResolvedValue(undefined),
    waitForElement: vi.fn().mockResolvedValue(null),
    isAWSConsolePage: vi.fn().mockReturnValue(false),
    isAWSConsoleHomepage: vi.fn().mockReturnValue(false),
    location: { getHostname: vi.fn(), getPathname: vi.fn() },
    parseServiceIdFromUrl: vi.fn((url) => actual.parseServiceIdFromUrl(url))
  };
});

vi.mock('../../src/utils/storage', () => ({
  saveServicesToStorage: vi.fn(),
  loadServicesFromStorage: vi.fn().mockReturnValue(undefined)
}));

vi.mock('../../src/utils/region', () => ({
  detectRegion: vi.fn().mockReturnValue('us-east-1')
}));

vi.mock('../../src/services/icon-extractor', () => ({
  extractIconUrlsFromConsole: vi.fn().mockResolvedValue({})
}));

vi.mock('../../src/services/icon-validator', () => ({
  isValidIconUrl: vi.fn().mockResolvedValue(true),
  updateServiceIcons: vi.fn().mockResolvedValue([])
}));

vi.mock('../../src/services/recently-visited-parser', () => ({
  waitForRecentlyVisitedWidget: vi.fn().mockResolvedValue(false),
  parseRecentlyVisited: vi.fn().mockResolvedValue([])
}));

vi.mock('../../src/services/service-merger', () => ({
  mergeServices: vi.fn().mockReturnValue([])
}));

vi.mock('../../src/quickbar/injector', () => ({
  injectServices: vi.fn().mockResolvedValue(true),
  QUICKBAR_SELECTORS: []
}));

vi.mock('../../src/settings', () => ({
  loadSettings: vi.fn().mockResolvedValue({
    favoriteIds: [],
    maxServices: 10,
    visualMode: 'light'
  }),
  applyVisualMode: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../src/browser-api', () => ({
  isSafari: vi.fn(() => false),
  storage: {
    local: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined)
    },
    sync: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined)
    },
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn()
    }
  }
}));

import {
  waitForDOMReady,
  isAWSConsolePage,
  isAWSConsoleHomepage,
  waitForElement
} from '../../src/utils/dom';
import { saveServicesToStorage, loadServicesFromStorage } from '../../src/utils/storage';
import { detectRegion } from '../../src/utils/region';
import {
  waitForRecentlyVisitedWidget,
  parseRecentlyVisited
} from '../../src/services/recently-visited-parser';
import { mergeServices } from '../../src/services/service-merger';
import { injectServices } from '../../src/quickbar/injector';
import { loadSettings, applyVisualMode } from '../../src/settings';
import { storage as browserStorage, isSafari } from '../../src/browser-api';

describe('Content Script', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (isSafari as Mock).mockReturnValue(false);
    (applyVisualMode as Mock).mockResolvedValue(undefined);
  });

  it('should call init on import', async () => {
    vi.resetModules();
    await import('../../src/content');

    // Wait for async init to complete
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(waitForDOMReady).toHaveBeenCalled();
  });

  it('should exit early when not on AWS Console page', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(false);

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(waitForDOMReady).toHaveBeenCalled();
    expect(isAWSConsolePage).toHaveBeenCalled();
    expect(loadSettings).not.toHaveBeenCalled();
  });

  it('should load settings and apply visual mode on AWS Console page', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: ['ec2'],
      maxServices: 10,
      visualMode: 'dark'
    });

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(loadSettings).toHaveBeenCalled();
    expect(applyVisualMode).toHaveBeenCalledWith('dark');
  });

  it('should inject the quickbar without waiting for theme sync', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: ['ec2'],
      maxServices: 10,
      visualMode: 'dark'
    });
    (loadServicesFromStorage as Mock).mockReturnValue(undefined);
    (mergeServices as Mock).mockReturnValue([
      {
        id: 'ec2',
        name: 'EC2',
        iconUrl: null,
        consoleUrl: 'https://console.aws.amazon.com/ec2',
        source: 'user'
      }
    ]);
    (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
    (injectServices as Mock).mockResolvedValue(true);
    // Theme sync never resolves; injection must not wait for it.
    (applyVisualMode as Mock).mockReturnValue(new Promise<void>(() => {}));

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(injectServices).toHaveBeenCalledTimes(1);
  });

  it('should parse recently visited on homepage', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(true);
    (waitForRecentlyVisitedWidget as Mock).mockResolvedValue(true);
    (parseRecentlyVisited as Mock).mockResolvedValue([
      {
        id: 's3',
        name: 'S3',
        iconUrl: null,
        consoleUrl: 'https://console.aws.amazon.com/s3',
        source: 'recent'
      }
    ]);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: ['ec2'],
      maxServices: 10,
      visualMode: 'light'
    });
    (mergeServices as Mock).mockReturnValue([
      {
        id: 'ec2',
        name: 'EC2',
        iconUrl: null,
        consoleUrl: 'https://console.aws.amazon.com/ec2',
        source: 'user'
      },
      {
        id: 's3',
        name: 'S3',
        iconUrl: null,
        consoleUrl: 'https://console.aws.amazon.com/s3',
        source: 'recent'
      }
    ]);

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(waitForRecentlyVisitedWidget).toHaveBeenCalled();
    expect(parseRecentlyVisited).toHaveBeenCalled();
    expect(mergeServices).toHaveBeenCalled();
    expect(saveServicesToStorage).toHaveBeenCalled();
  });

  it('should load from cached storage on non-homepage', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadServicesFromStorage as Mock).mockReturnValue([
      {
        id: 's3',
        name: 'S3',
        iconUrl: null,
        consoleUrl: 'https://console.aws.amazon.com/s3',
        source: 'recent'
      }
    ]);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: ['ec2'],
      maxServices: 10,
      visualMode: 'light'
    });

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(loadServicesFromStorage).toHaveBeenCalled();
    expect(mergeServices).toHaveBeenCalled();
  });

  it('should cap merged services at maxServices', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadServicesFromStorage as Mock).mockReturnValue(undefined);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: ['a', 'b', 'c', 'd', 'e'],
      maxServices: 3,
      visualMode: 'light'
    });
    const fiveServices = [
      { id: 'a', name: 'A', iconUrl: null, consoleUrl: 'https://a.com', source: 'user' },
      { id: 'b', name: 'B', iconUrl: null, consoleUrl: 'https://b.com', source: 'user' },
      { id: 'c', name: 'C', iconUrl: null, consoleUrl: 'https://c.com', source: 'user' },
      { id: 'd', name: 'D', iconUrl: null, consoleUrl: 'https://d.com', source: 'user' },
      { id: 'e', name: 'E', iconUrl: null, consoleUrl: 'https://e.com', source: 'user' }
    ];
    (mergeServices as Mock).mockReturnValue(fiveServices);
    (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
    (injectServices as Mock).mockResolvedValue(true);

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Should be capped at 3
    const injectedServices = (injectServices as Mock).mock.calls[0][0];
    expect(injectedServices.length).toBe(3);
  });

  it('should write injection status to storage', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadServicesFromStorage as Mock).mockReturnValue(undefined);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: [],
      maxServices: 10,
      visualMode: 'light'
    });
    (mergeServices as Mock).mockReturnValue([
      { id: 's3', name: 'S3', iconUrl: null, consoleUrl: 'https://s3.com', source: 'recent' }
    ]);
    (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
    (injectServices as Mock).mockResolvedValue(true);

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(browserStorage.local.set).toHaveBeenCalledWith({ injectionStatus: 'success' });
  });

  it('should write no-native-pin status when injection fails', async () => {
    (isAWSConsolePage as Mock).mockReturnValue(true);
    (isAWSConsoleHomepage as Mock).mockReturnValue(false);
    (loadServicesFromStorage as Mock).mockReturnValue(undefined);
    (loadSettings as Mock).mockResolvedValue({
      favoriteIds: [],
      maxServices: 10,
      visualMode: 'light'
    });
    (mergeServices as Mock).mockReturnValue([]);
    (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
    (injectServices as Mock).mockResolvedValue(false);

    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(browserStorage.local.set).toHaveBeenCalledWith({ injectionStatus: 'no-native-pin' });
  });

  describe('storage.onChanged handler', () => {
    it('should register a storage.onChanged listener on import', async () => {
      vi.resetModules();
      await import('../../src/content');
      expect(browserStorage.onChanged.addListener).toHaveBeenCalledWith(expect.any(Function));
    });

    it('should re-render quickbar on non-homepage when cachedServices changes in local storage', async () => {
      vi.resetModules();
      (isAWSConsolePage as Mock).mockReturnValue(true);
      (isAWSConsoleHomepage as Mock).mockReturnValue(false);
      (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
      (loadSettings as Mock).mockResolvedValue({
        favoriteIds: [],
        maxServices: 10,
        visualMode: 'light'
      });

      const newServices = [
        {
          id: 's3',
          name: 'S3',
          iconUrl: 'https://...',
          consoleUrl: 'https://...',
          source: 'recent'
        }
      ];
      (loadServicesFromStorage as Mock).mockReturnValue(newServices);
      (mergeServices as Mock).mockReturnValue(newServices);

      await import('../../src/content');
      await new Promise((resolve) => setTimeout(resolve, 50));
      (injectServices as Mock).mockClear();

      const calls = (browserStorage.onChanged.addListener as Mock).mock.calls;
      const handler = calls[0]?.[0];
      handler(
        { cachedServices: { newValue: { services: newServices, timestamp: Date.now() } } },
        'local'
      );

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(injectServices).toHaveBeenCalledWith(newServices, expect.any(Object));
    });

    it('should re-render quickbar when userFavorites or maxServices changes in sync storage', async () => {
      vi.resetModules();
      (isAWSConsolePage as Mock).mockReturnValue(true);
      (isAWSConsoleHomepage as Mock).mockReturnValue(false);
      (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
      (loadSettings as Mock).mockResolvedValue({
        favoriteIds: ['s3'],
        maxServices: 10,
        visualMode: 'light'
      });
      (loadServicesFromStorage as Mock).mockReturnValue([]);
      (mergeServices as Mock).mockReturnValue([]);

      await import('../../src/content');
      await new Promise((resolve) => setTimeout(resolve, 50));
      (injectServices as Mock).mockClear();

      const calls = (browserStorage.onChanged.addListener as Mock).mock.calls;
      const handler = calls[0]?.[0];
      handler({ userFavorites: { newValue: ['s3'] } }, 'sync');

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(injectServices).toHaveBeenCalled();
    });

    it('should apply visual mode when visualMode changes in sync storage', async () => {
      vi.resetModules();
      (isAWSConsolePage as Mock).mockReturnValue(true);
      (isAWSConsoleHomepage as Mock).mockReturnValue(false);

      await import('../../src/content');
      await new Promise((resolve) => setTimeout(resolve, 50));
      (applyVisualMode as Mock).mockClear();
      // The real applyVisualMode is async; re-establish the resolved promise
      // the production .catch() handler depends on after module re-import.
      (applyVisualMode as Mock).mockResolvedValue(undefined);

      const calls = (browserStorage.onChanged.addListener as Mock).mock.calls;
      const handler = calls[0]?.[0];
      handler({ visualMode: { newValue: 'dark' } }, 'sync');

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(applyVisualMode).toHaveBeenCalledWith('dark');
    });

    it('should handle sync key changes arriving in local storage on Safari', async () => {
      vi.resetModules();
      (isSafari as Mock).mockReturnValue(true);
      (isAWSConsolePage as Mock).mockReturnValue(true);
      (isAWSConsoleHomepage as Mock).mockReturnValue(false);
      (waitForElement as Mock).mockResolvedValue(document.createElement('ol'));
      (loadSettings as Mock).mockResolvedValue({
        favoriteIds: ['s3'],
        maxServices: 10,
        visualMode: 'dark'
      });
      (loadServicesFromStorage as Mock).mockReturnValue([]);
      (mergeServices as Mock).mockReturnValue([]);

      await import('../../src/content');
      await new Promise((resolve) => setTimeout(resolve, 50));
      (injectServices as Mock).mockClear();
      (applyVisualMode as Mock).mockClear();
      (applyVisualMode as Mock).mockResolvedValue(undefined);

      const calls = (browserStorage.onChanged.addListener as Mock).mock.calls;
      const handler = calls[0]?.[0];
      handler(
        {
          userFavorites: { newValue: ['s3'] },
          visualMode: { newValue: 'dark' }
        },
        'local'
      );

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(injectServices).toHaveBeenCalled();
      expect(applyVisualMode).toHaveBeenCalledWith('dark');
    });
  });
});
