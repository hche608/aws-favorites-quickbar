/**
 * Unit tests for service-click-handler.ts
 * Tests service click handling and favorite toggling
 */

import { setupDOM, teardownDOM } from '../../helpers/dom-helpers';
import { createServiceClickHandler } from '../../../src/popup/service-click-handler';
import * as storage from '../../../src/popup/storage';
import * as uiState from '../../../src/popup/ui-state';

// Mock the dependencies
vi.mock('../../../src/popup/storage');
vi.mock('../../../src/popup/ui-state');

describe('service-click-handler', () => {
  let mockIsServiceSelected: Mock;
  let mockGetCurrentFavorites: Mock;
  let mockSetCurrentFavorites: Mock;
  let mockOnFavoritesChanged: Mock;

  beforeEach(() => {
    teardownDOM();

    // Setup mocks
    mockIsServiceSelected = vi.fn();
    mockGetCurrentFavorites = vi.fn();
    mockSetCurrentFavorites = vi.fn();
    mockOnFavoritesChanged = vi.fn();

    // Mock storage functions
    (storage.addFavorite as Mock).mockResolvedValue(['ec2']);
    (storage.removeFavorite as Mock).mockResolvedValue([]);

    // Mock UI state functions
    (uiState.showStorageWarning as Mock).mockImplementation(() => {});
  });

  afterEach(() => {
    teardownDOM();
    vi.clearAllMocks();
  });

  describe('createServiceClickHandler', () => {
    it('should create a handler function', () => {
      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      expect(typeof handler).toBe('function');
    });

    it('should add service to favorites when not selected', async () => {
      vi.useFakeTimers();

      mockIsServiceSelected.mockReturnValue(false);
      mockGetCurrentFavorites.mockReturnValue([]);

      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      const event = new MouseEvent('click', { bubbles: true });
      await handler(event, 'ec2');

      expect(storage.addFavorite).toHaveBeenCalledWith('ec2');
      expect(mockSetCurrentFavorites).toHaveBeenCalledWith(['ec2']);

      vi.runAllTimers();
      expect(mockOnFavoritesChanged).toHaveBeenCalled();

      vi.useRealTimers();
    });

    it('should remove service from favorites when selected', async () => {
      vi.useFakeTimers();

      mockIsServiceSelected.mockReturnValue(true);
      mockGetCurrentFavorites.mockReturnValue(['ec2', 's3']);

      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      const event = new MouseEvent('click', { bubbles: true });
      await handler(event, 'ec2');

      expect(storage.removeFavorite).toHaveBeenCalledWith('ec2');
      expect(mockSetCurrentFavorites).toHaveBeenCalledWith(['s3']);

      vi.runAllTimers();
      expect(mockOnFavoritesChanged).toHaveBeenCalled();

      vi.useRealTimers();
    });

    it('should handle case-insensitive service ID matching when removing', async () => {
      vi.useFakeTimers();

      mockIsServiceSelected.mockReturnValue(true);
      mockGetCurrentFavorites.mockReturnValue(['EC2', 's3']);

      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      const event = new MouseEvent('click', { bubbles: true });
      await handler(event, 'ec2');

      expect(mockSetCurrentFavorites).toHaveBeenCalledWith(['s3']);

      vi.useRealTimers();
    });

    it('should show warning on storage error', async () => {
      mockIsServiceSelected.mockReturnValue(false);
      mockGetCurrentFavorites.mockReturnValue([]);
      (storage.addFavorite as Mock).mockRejectedValue(new Error('Storage error'));

      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      const event = new MouseEvent('click', { bubbles: true });
      await handler(event, 'ec2');

      expect(console.error).toHaveBeenCalled();
      expect(uiState.showStorageWarning).toHaveBeenCalledWith(
        'Failed to save your selection. Please check your browser storage settings and try again.'
      );
    });

    it('should not retry automatically in the background after a storage error', async () => {
      vi.useFakeTimers();

      mockIsServiceSelected.mockReturnValue(false);
      mockGetCurrentFavorites.mockReturnValue([]);
      (storage.addFavorite as Mock).mockRejectedValue(new Error('Storage error'));

      const handler = createServiceClickHandler(
        mockIsServiceSelected,
        mockGetCurrentFavorites,
        mockSetCurrentFavorites,
        mockOnFavoritesChanged
      );

      const event = new MouseEvent('click', { bubbles: true });
      await handler(event, 'ec2');

      vi.advanceTimersByTime(1500);
      await Promise.resolve();

      expect(storage.addFavorite).toHaveBeenCalledTimes(1);

      vi.useRealTimers();
    });
  });
});
