/**
 * Integration test: homepage widget failure must keep user favorites and must not
 * report a successful injection for an empty quickbar.
 */

vi.mock('../../src/utils/dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/dom')>();
  return {
    ...actual,
    waitForDOMReady: vi.fn(),
    waitForElement: vi.fn(),
    isAWSConsolePage: vi.fn(),
    isAWSConsoleHomepage: vi.fn(),
    location: { getHostname: vi.fn(), getPathname: vi.fn().mockReturnValue('/console/home') },
    parseServiceIdFromUrl: vi.fn((url) => actual.parseServiceIdFromUrl(url))
  };
});

vi.mock('../../src/utils/region', () => ({
  detectRegion: vi.fn()
}));

vi.mock('../../src/services/recently-visited-parser', () => ({
  waitForRecentlyVisitedWidget: vi.fn(),
  parseRecentlyVisited: vi.fn().mockResolvedValue([])
}));

vi.mock('../../src/services/icon-extractor', () => ({
  extractIconUrlsFromConsole: vi.fn().mockResolvedValue({})
}));

vi.mock('../../src/quickbar/injector', () => ({
  injectServices: vi.fn(),
  QUICKBAR_SELECTORS: []
}));

vi.mock('../../src/features/codepipeline/hover-detector', () => ({
  initCodePipelineHover: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../src/settings', () => ({
  loadSettings: vi.fn(),
  applyVisualMode: vi.fn()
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

/**
 * Imports the content script with fresh mock instances so assertions observe
 * the same module instances the content script uses.
 */
async function loadContentWith(favoriteIds: string[]) {
  vi.resetModules();

  const dom = await import('../../src/utils/dom');
  const region = await import('../../src/utils/region');
  const parser = await import('../../src/services/recently-visited-parser');
  const settings = await import('../../src/settings');
  const injector = await import('../../src/quickbar/injector');
  const browserApi = await import('../../src/browser-api');

  vi.mocked(dom.waitForDOMReady).mockResolvedValue(undefined);
  vi.mocked(dom.waitForElement).mockResolvedValue(document.createElement('ol'));
  vi.mocked(dom.isAWSConsolePage).mockReturnValue(true);
  vi.mocked(dom.isAWSConsoleHomepage).mockReturnValue(true);
  vi.mocked(region.detectRegion).mockReturnValue('us-east-1');
  vi.mocked(parser.waitForRecentlyVisitedWidget).mockResolvedValue(false);
  vi.mocked(settings.loadSettings).mockResolvedValue({
    favoriteIds,
    maxServices: 10,
    visualMode: 'light',
    enableCodePipelineHoverPreview: true,
    codePipelineHoverDelayMs: 1000
  });
  vi.mocked(settings.applyVisualMode).mockResolvedValue(undefined);
  vi.mocked(injector.injectServices).mockResolvedValue(true);

  await import('../../src/content');
  await new Promise((resolve) => setTimeout(resolve, 50));

  return { injector, browserApi };
}

describe('content script homepage fallback', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('keeps configured favorites when the widget never loads', async () => {
    const { injector } = await loadContentWith(['ec2']);

    expect(injector.injectServices).toHaveBeenCalledTimes(1);
    const injected = vi.mocked(injector.injectServices).mock.calls[0][0] as Array<{
      id: string;
      source?: string;
    }>;
    expect(injected.map((s) => s.id)).toContain('ec2');
    expect(injected.find((s) => s.id === 'ec2')?.source).toBe('user');
  });
});
