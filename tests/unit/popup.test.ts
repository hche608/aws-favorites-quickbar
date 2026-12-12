/**
 * Unit tests for popup.ts
 *
 * popup.ts adds a DOMContentLoaded listener on import, which calls initializePopup().
 * We test by setting up the DOM first, then triggering DOMContentLoaded.
 */

// Mock all dependencies
vi.mock('../../src/popup/storage', () => ({
  loadUserFavorites: vi.fn().mockResolvedValue(undefined),
  loadCachedServices: vi.fn().mockResolvedValue(undefined),
  loadMaxServices: vi.fn().mockResolvedValue(undefined),
  saveMaxServices: vi.fn().mockResolvedValue(undefined),
  loadVisualMode: vi.fn().mockResolvedValue(undefined),
  saveVisualMode: vi.fn().mockResolvedValue(undefined),
  loadCodePipelineHoverPreference: vi.fn().mockResolvedValue(undefined),
  saveCodePipelineHoverPreference: vi.fn().mockResolvedValue(undefined),
  loadCodePipelineHoverDelay: vi.fn().mockResolvedValue(undefined),
  saveCodePipelineHoverDelay: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../src/popup/search', () => ({
  searchServices: vi.fn().mockReturnValue([]),
  ensureFavoritesInList: vi.fn((services) => services || [])
}));

vi.mock('../../src/popup/ui-state', () => ({
  showErrorState: vi.fn(),
  updateEmptyState: vi.fn(),
  showStorageWarning: vi.fn(),
  setPopupTheme: vi.fn(),
  updateFavoritesBadge: vi.fn(),
  setupClearSearchButton: vi.fn()
}));

vi.mock('../../src/popup/service-list-renderer', () => ({
  renderServiceList: vi.fn(),
  isServiceSelected: vi.fn().mockReturnValue(false)
}));

vi.mock('../../src/popup/service-click-handler', () => ({
  createServiceClickHandler: vi.fn().mockReturnValue(vi.fn())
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
    }
  }
}));

import {
  loadUserFavorites,
  loadCachedServices,
  loadMaxServices,
  saveMaxServices,
  loadVisualMode,
  saveVisualMode,
  loadCodePipelineHoverPreference,
  saveCodePipelineHoverPreference
} from '../../src/popup/storage';
import { showErrorState, showStorageWarning, updateEmptyState } from '../../src/popup/ui-state';
import { renderServiceList } from '../../src/popup/service-list-renderer';
import { createServiceClickHandler } from '../../src/popup/service-click-handler';
import { searchServices } from '../../src/popup/search';
import { storage } from '../../src/browser-api';
import { Service } from '../../src/types';

function setupPopupDOM(): void {
  document.body.innerHTML = `
    <div class="container">
      <div class="search-container">
        <input type="text" id="searchInput" />
      </div>
      <div id="pinningNote" class="info-banner" style="display: none;"></div>
      <div class="settings-container">
        <input type="number" id="maxServicesInput" min="1" max="50" value="10" />
      </div>
      <div class="settings-container">
        <select id="visualModeSelect">
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
      <div class="settings-container">
        <input type="checkbox" id="codePipelineHoverInput" checked />
      </div>
      <div id="serviceList" class="service-list"></div>
      <div id="emptyState" style="display: none;"></div>
      <div id="errorState" style="display: none;">
        <button id="retryButton">Retry</button>
      </div>
    </div>
  `;
}

describe('Popup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupPopupDOM();
    // Default mocks that all tests need
    (storage.local.get as Mock).mockResolvedValue({});
    (loadMaxServices as Mock).mockResolvedValue(undefined);
    (loadVisualMode as Mock).mockResolvedValue(undefined);
    (loadCodePipelineHoverPreference as Mock).mockResolvedValue(undefined);
    (loadCachedServices as Mock).mockResolvedValue(undefined);
    (loadUserFavorites as Mock).mockResolvedValue(undefined);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('initializePopup', () => {
    it('should load settings into UI on initialization', async () => {
      (loadMaxServices as Mock).mockResolvedValue(15);
      (loadVisualMode as Mock).mockResolvedValue('dark');
      (loadCachedServices as Mock).mockResolvedValue(undefined);
      (loadUserFavorites as Mock).mockResolvedValue(undefined);

      vi.resetModules();
      await import('../../src/popup');

      // Trigger DOMContentLoaded
      document.dispatchEvent(new Event('DOMContentLoaded'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(loadMaxServices).toHaveBeenCalled();
      expect(loadVisualMode).toHaveBeenCalled();

      const maxInput = document.getElementById('maxServicesInput') as HTMLInputElement;
      expect(maxInput.value).toBe('15');

      const visualSelect = document.getElementById('visualModeSelect') as HTMLSelectElement;
      expect(visualSelect.value).toBe('dark');
    });

    it('should use defaults when settings are undefined (first launch)', async () => {
      (loadMaxServices as Mock).mockResolvedValue(undefined);
      (loadVisualMode as Mock).mockResolvedValue(undefined);
      (loadCachedServices as Mock).mockResolvedValue(undefined);
      (loadUserFavorites as Mock).mockResolvedValue(undefined);

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 50));

      const maxInput = document.getElementById('maxServicesInput') as HTMLInputElement;
      expect(maxInput.value).toBe('10');

      const visualSelect = document.getElementById('visualModeSelect') as HTMLSelectElement;
      expect(visualSelect.value).toBe('light');
    });

    it('should load and render services', async () => {
      const services: Record<string, Service> = {
        s3: { id: 's3', name: 'S3', iconUrl: null, consoleUrl: 'https://console.aws.amazon.com/s3' }
      };
      (loadCachedServices as Mock).mockResolvedValue(services);
      (loadUserFavorites as Mock).mockResolvedValue(['s3']);

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(loadCachedServices).toHaveBeenCalled();
      expect(loadUserFavorites).toHaveBeenCalled();
      expect(renderServiceList).toHaveBeenCalled();
    });

    it('should show warning when no cached services exist', async () => {
      (loadCachedServices as Mock).mockResolvedValue(undefined);
      (loadUserFavorites as Mock).mockResolvedValue(undefined);

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(showStorageWarning).toHaveBeenCalledWith(
        'No services found. Visit the AWS Console homepage to populate the list.'
      );
    });
  });

  describe('settings changes', () => {
    beforeEach(async () => {
      (loadMaxServices as Mock).mockResolvedValue(10);
      (loadVisualMode as Mock).mockResolvedValue('light');
      (loadCachedServices as Mock).mockResolvedValue(undefined);
      (loadUserFavorites as Mock).mockResolvedValue(undefined);

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    it('should save maxServices when input changes', async () => {
      const maxInput = document.getElementById('maxServicesInput') as HTMLInputElement;
      maxInput.value = '20';
      maxInput.dispatchEvent(new Event('change'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(saveMaxServices).toHaveBeenCalledWith(20);
    });

    it('should not save maxServices when value is out of range', async () => {
      const maxInput = document.getElementById('maxServicesInput') as HTMLInputElement;
      maxInput.value = '0';
      maxInput.dispatchEvent(new Event('change'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(saveMaxServices).not.toHaveBeenCalled();
    });

    it('should save visualMode when select changes', async () => {
      const visualSelect = document.getElementById('visualModeSelect') as HTMLSelectElement;
      visualSelect.value = 'dark';
      visualSelect.dispatchEvent(new Event('change'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(saveVisualMode).toHaveBeenCalledWith('dark');
    });

    it('should show storage warning when saving settings fails', async () => {
      (saveMaxServices as Mock).mockRejectedValueOnce(new Error('Quota exceeded'));
      const maxInput = document.getElementById('maxServicesInput') as HTMLInputElement;
      maxInput.value = '25';
      maxInput.dispatchEvent(new Event('change'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(showStorageWarning).toHaveBeenCalledWith(
        'Failed to save max services setting. Please try again.'
      );
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      const services: Record<string, Service> = {
        s3: {
          id: 's3',
          name: 'S3',
          iconUrl: null,
          consoleUrl: 'https://console.aws.amazon.com/s3'
        },
        ec2: {
          id: 'ec2',
          name: 'EC2',
          iconUrl: null,
          consoleUrl: 'https://console.aws.amazon.com/ec2'
        }
      };
      (loadCachedServices as Mock).mockResolvedValue(services);
      (loadUserFavorites as Mock).mockResolvedValue([]);
      (loadMaxServices as Mock).mockResolvedValue(10);
      (loadVisualMode as Mock).mockResolvedValue('light');
      (searchServices as Mock).mockReturnValue([
        { id: 's3', name: 'S3', iconUrl: null, consoleUrl: 'https://console.aws.amazon.com/s3' }
      ]);

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    it('should filter services on search input without re-reading storage.local', async () => {
      (storage.local.get as Mock).mockClear();

      const searchInput = document.getElementById('searchInput') as HTMLInputElement;
      searchInput.value = 's3';
      searchInput.dispatchEvent(new Event('input'));

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(searchServices).toHaveBeenCalledWith('s3', expect.any(Array), expect.any(Array));
      expect(renderServiceList).toHaveBeenCalled();
      expect(storage.local.get).not.toHaveBeenCalled();
    });
  });

  describe('pinning note', () => {
    it('should show pinning note when injection status is not success', async () => {
      (storage.local.get as Mock).mockResolvedValue({ injectionStatus: 'no-native-pin' });
      (loadCachedServices as Mock).mockResolvedValue({
        s3: { id: 's3', name: 'S3', iconUrl: null, consoleUrl: 'https://a.com' }
      });
      (loadUserFavorites as Mock).mockResolvedValue(['s3']);
      (loadMaxServices as Mock).mockResolvedValue(10);
      (loadVisualMode as Mock).mockResolvedValue('light');

      let updateFavorites: (favorites: string[]) => void = () => {};
      let rerender = () => {};
      (createServiceClickHandler as Mock).mockImplementation(
        (
          _isSelected: unknown,
          _getFavorites: unknown,
          onFavoritesChanged: (favorites: string[]) => void,
          onRenderComplete: () => void
        ) => {
          updateFavorites = onFavoritesChanged;
          rerender = onRenderComplete;
          return vi.fn();
        }
      );
      (renderServiceList as Mock).mockImplementation(
        (_element, _services, _favorites, _query, _click, onComplete) => {
          onComplete?.();
        }
      );

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 100));

      const note = document.getElementById('pinningNote')!;
      expect(note.style.display).toBe('block');

      updateFavorites([]);
      rerender();

      expect(note.style.display).toBe('none');
      expect(updateEmptyState).toHaveBeenLastCalledWith(expect.anything(), [], '');
    });

    it('should hide pinning note and show empty state when there are no favorites', async () => {
      (storage.local.get as Mock).mockResolvedValue({ injectionStatus: 'no-native-pin' });
      (loadCachedServices as Mock).mockResolvedValue({});
      (loadUserFavorites as Mock).mockResolvedValue([]);
      (loadMaxServices as Mock).mockResolvedValue(10);
      (loadVisualMode as Mock).mockResolvedValue('light');
      (renderServiceList as Mock).mockImplementation(
        (_element, _services, _favorites, _query, _click, onComplete) => {
          onComplete?.();
        }
      );

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 100));

      const note = document.getElementById('pinningNote')!;
      expect(note.style.display).toBe('none');
      expect(updateEmptyState).toHaveBeenCalledWith(expect.anything(), [], '');
    });

    it('should hide pinning note when injection status is success', async () => {
      (storage.local.get as Mock).mockResolvedValue({ injectionStatus: 'success' });
      (loadCachedServices as Mock).mockResolvedValue({
        s3: { id: 's3', name: 'S3', iconUrl: null, consoleUrl: 'https://a.com' }
      });
      (loadUserFavorites as Mock).mockResolvedValue(['s3']);
      (loadMaxServices as Mock).mockResolvedValue(10);
      (loadVisualMode as Mock).mockResolvedValue('light');

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 100));

      const note = document.getElementById('pinningNote')!;
      expect(note.style.display).toBe('none');
    });
  });

  describe('load failure', () => {
    it('should show the error state when cached services fail to load', async () => {
      (loadCachedServices as Mock).mockRejectedValue(new Error('storage unavailable'));

      vi.resetModules();
      await import('../../src/popup');

      document.dispatchEvent(new Event('DOMContentLoaded'));
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(showErrorState).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        true,
        expect.any(String)
      );
      expect(document.getElementById('retryButton')).not.toBeNull();
    });
  });
});
