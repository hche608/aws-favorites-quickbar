/**
 * Integration test: homepage widget failure must keep user favorites and must not
 * report a successful injection for an empty quickbar.
 */

vi.mock('../../src/utils/dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/dom')>();
  return {
    ...actual,
    waitForDOMReady: vi.fn().mockResolvedValue(undefined),
    waitForElement: vi.fn().mockResolvedValue(document.createElement('ol')),
    isAWSConsolePage: vi.fn().mockReturnValue(true),
    isAWSConsoleHomepage: vi.fn().mockReturnValue(true),
    location: { getHostname: vi.fn(), getPathname: vi.fn().mockReturnValue('/console/home') },
    parseServiceIdFromUrl: vi.fn((url) => actual.parseServiceIdFromUrl(url))
  };
});

vi.mock('../../src/utils/region', () => ({
  detectRegion: vi.fn().mockReturnValue('us-east-1')
}));

vi.mock('../../src/services/recently-visited-parser', () => ({
  waitForRecentlyVisitedWidget: vi.fn().mockResolvedValue(false),
  parseRecentlyVisited: vi.fn().mockResolvedValue([])
}));

vi.mock('../../src/services/icon-extractor', () => ({
  extractIconUrlsFromConsole: vi.fn().mockResolvedValue({})
}));

vi.mock('../../src/quickbar/injector', () => ({
  injectServices: vi.fn().mockResolvedValue(true),
  QUICKBAR_SELECTORS: []
}));

vi.mock('../../src/features/codepipeline/hover-detector', () => ({
  initCodePipelineHover: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../src/settings', () => ({
  loadSettings: vi.fn().mockResolvedValue({
    favoriteIds: ['ec2'],
    maxServices: 10,
    visualMode: 'light'
  }),
  applyVisualMode: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../src/browser-api', () => ({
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

import { injectServices } from '../../src/quickbar/injector';
import { storage as browserStorage } from '../../src/browser-api';

describe('content script homepage fallback', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('keeps configured favorites and does not report success when the widget never loads', async () => {
    vi.resetModules();
    await import('../../src/content');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(injectServices).toHaveBeenCalledTimes(1);
    const injected = (injectServices as jest.Mock).mock.calls[0][0] as Array<{
      id: string;
      source?: string;
    }>;
    expect(injected.map((s) => s.id)).toContain('ec2');
    expect(injected.find((s) => s.id === 'ec2')?.source).toBe('user');

    expect(browserStorage.local.set).toHaveBeenCalledWith({
      injectionStatus: 'no-native-pin'
    });
    expect(browserStorage.local.set).not.toHaveBeenCalledWith({ injectionStatus: 'success' });
  });
});
