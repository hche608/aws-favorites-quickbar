/**
 * Unit tests for storage utilities (src/utils/storage.ts)
 *
 * Tests verify:
 * - saveServicesToStorage saves to both localStorage and browser.storage
 * - loadServicesFromStorage returns undefined when no data (not empty array)
 * - loadServicesFromStorage returns service array when data exists
 * - loadServicesFromStorage returns undefined on malformed JSON or storage errors
 * - loadUserFavorites returns undefined when not initialized
 */

import {
  saveServicesToStorage,
  loadServicesFromStorage,
  loadUserFavorites
} from '../../../src/utils/storage';
import { Service } from '../../../src/types';
import { setupChromeMocks, setupFirefoxMocks, clearAllBrowserMocks } from '../../helpers/mocks';

// Mock the browser-api module
vi.mock('../../../src/browser-api', () => {
  const mockStorage = {
    local: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(undefined)
    },
    sync: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(undefined)
    }
  };

  return {
    storage: mockStorage
  };
});

import { storage as mockBrowserStorage } from '../../../src/browser-api';

describe('Storage Utilities', () => {
  beforeEach(() => {
    setupChromeMocks();
    setupFirefoxMocks();
    localStorage.clear();
    vi.clearAllMocks();
    // Reset the mock to return a proper Promise
    (mockBrowserStorage.local.set as Mock).mockResolvedValue(undefined);
    (mockBrowserStorage.local.get as Mock).mockResolvedValue({});
    (mockBrowserStorage.sync.get as Mock).mockResolvedValue({});
  });

  afterEach(() => {
    clearAllBrowserMocks();
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('saveServicesToStorage', () => {
    it('should save services to localStorage with timestamp', () => {
      const services: Service[] = [
        {
          id: 's3',
          name: 'S3',
          iconUrl: 'https://example.com/s3.png',
          consoleUrl: 'https://console.aws.amazon.com/s3'
        },
        {
          id: 'ec2',
          name: 'EC2',
          iconUrl: 'https://example.com/ec2.png',
          consoleUrl: 'https://console.aws.amazon.com/ec2'
        }
      ];

      saveServicesToStorage(services);

      const stored = localStorage.getItem('awsFavoritesQuickbar_services');
      expect(stored).toBeTruthy();

      const savedData = JSON.parse(stored!);
      expect(savedData.services).toEqual(services);
      expect(savedData.timestamp).toBeDefined();
      expect(typeof savedData.timestamp).toBe('number');
    });

    it('should save services to browser.storage.local', () => {
      const services: Service[] = [
        {
          id: 's3',
          name: 'S3',
          iconUrl: 'https://example.com/s3.png',
          consoleUrl: 'https://console.aws.amazon.com/s3'
        }
      ];

      saveServicesToStorage(services);

      expect(mockBrowserStorage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          cachedServices: expect.objectContaining({
            services: services,
            timestamp: expect.any(Number)
          })
        })
      );
    });

    it('should handle empty services array', () => {
      saveServicesToStorage([]);

      const stored = localStorage.getItem('awsFavoritesQuickbar_services');
      const savedData = JSON.parse(stored!);
      expect(savedData.services).toEqual([]);
    });

    it('should log error when browser.storage write fails', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      (mockBrowserStorage.local.set as Mock).mockRejectedValue(new Error('Browser storage error'));

      const services: Service[] = [
        {
          id: 's3',
          name: 'S3',
          iconUrl: 'https://example.com/s3.png',
          consoleUrl: 'https://console.aws.amazon.com/s3'
        }
      ];

      saveServicesToStorage(services);

      // Wait for the async catch to fire
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(consoleSpy).toHaveBeenCalledWith(
        'AWS Favorites Quickbar: Error saving to browser.storage',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });

    it('should not throw when localStorage write fails and still write browser storage', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('Storage quota exceeded');
      });
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const services: Service[] = [
        {
          id: 's3',
          name: 'S3',
          iconUrl: 'https://example.com/s3.png',
          consoleUrl: 'https://console.aws.amazon.com/s3'
        }
      ];

      expect(() => saveServicesToStorage(services)).not.toThrow();

      expect(mockBrowserStorage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          cachedServices: expect.objectContaining({ services })
        })
      );
      expect(warnSpy).toHaveBeenCalledWith(
        'AWS Favorites Quickbar: localStorage cache unavailable',
        expect.any(Error)
      );

      vi.restoreAllMocks();
    });
  });

  describe('loadServicesFromStorage', () => {
    const legacyServices: Service[] = [
      {
        id: 's3',
        name: 'S3',
        iconUrl: 'https://example.com/s3.png',
        consoleUrl: 'https://console.aws.amazon.com/s3'
      },
      {
        id: 'ec2',
        name: 'EC2',
        iconUrl: 'https://example.com/ec2.png',
        consoleUrl: 'https://console.aws.amazon.com/ec2'
      }
    ];

    it('should fall back to localStorage when browser storage is empty', async () => {
      localStorage.setItem(
        'awsFavoritesQuickbar_services',
        JSON.stringify({ services: legacyServices, timestamp: Date.now() })
      );

      const result = await loadServicesFromStorage();

      expect(result).toEqual(legacyServices);
    });

    it('should prefer browser.storage.local over a stale localStorage cache', async () => {
      const freshServices: Service[] = [
        {
          id: 'lambda',
          name: 'Lambda',
          iconUrl: null,
          consoleUrl: 'https://console.aws.amazon.com/lambda'
        }
      ];
      localStorage.setItem(
        'awsFavoritesQuickbar_services',
        JSON.stringify({ services: legacyServices, timestamp: Date.now() })
      );
      (mockBrowserStorage.local.get as Mock).mockResolvedValue({
        cachedServices: { services: freshServices, timestamp: Date.now() }
      });

      const result = await loadServicesFromStorage();

      expect(result).toEqual(freshServices);
    });

    it('should fall back to localStorage when browser storage read rejects', async () => {
      localStorage.setItem(
        'awsFavoritesQuickbar_services',
        JSON.stringify({ services: legacyServices, timestamp: Date.now() })
      );
      (mockBrowserStorage.local.get as Mock).mockRejectedValue(new Error('Storage error'));
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      await expect(loadServicesFromStorage()).resolves.toEqual(legacyServices);
      expect(warnSpy).toHaveBeenCalledWith(
        'AWS Favorites Quickbar: extension storage unavailable, using localStorage cache',
        expect.any(Error)
      );

      warnSpy.mockRestore();
    });

    it('should return undefined when no data exists', async () => {
      const result = await loadServicesFromStorage();

      expect(result).toBeUndefined();
    });

    it('should return undefined when data is invalid JSON', async () => {
      localStorage.setItem('awsFavoritesQuickbar_services', 'invalid json {');

      expect(await loadServicesFromStorage()).toBeUndefined();
    });

    it('should return undefined when localStorage.getItem throws', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError');
      });

      expect(await loadServicesFromStorage()).toBeUndefined();
      vi.restoreAllMocks();
    });

    it('should return undefined when services property is missing', async () => {
      const data = { timestamp: Date.now() };
      localStorage.setItem('awsFavoritesQuickbar_services', JSON.stringify(data));

      const result = await loadServicesFromStorage();

      expect(result).toBeUndefined();
    });

    it('should return undefined when services is not an array', async () => {
      const data = { services: 'not-an-array', timestamp: Date.now() };
      localStorage.setItem('awsFavoritesQuickbar_services', JSON.stringify(data));

      const result = await loadServicesFromStorage();

      expect(result).toBeUndefined();
    });

    it('should return undefined when services is null', async () => {
      const data = { services: null, timestamp: Date.now() };
      localStorage.setItem('awsFavoritesQuickbar_services', JSON.stringify(data));

      const result = await loadServicesFromStorage();

      expect(result).toBeUndefined();
    });
  });

  describe('loadUserFavorites', () => {
    it('should return stored favorites when they exist', async () => {
      const favorites = ['dynamodb', 'rds'];
      (mockBrowserStorage.sync.get as Mock).mockResolvedValue({ userFavorites: favorites });

      const result = await loadUserFavorites();

      expect(mockBrowserStorage.sync.get).toHaveBeenCalledWith(['userFavorites']);
      expect(result).toEqual(favorites);
    });

    it('should return undefined when no favorites exist (first launch)', async () => {
      (mockBrowserStorage.sync.get as Mock).mockResolvedValue({});

      const result = await loadUserFavorites();

      expect(result).toBeUndefined();
    });

    it('should throw when storage fails', async () => {
      (mockBrowserStorage.sync.get as Mock).mockRejectedValue(new Error('Storage error'));

      await expect(loadUserFavorites()).rejects.toThrow('Storage error');
    });
  });
});
