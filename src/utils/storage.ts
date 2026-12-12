/**
 * Storage utilities for managing service data
 *
 * This module provides utilities for saving and loading services from both
 * localStorage and browser.storage APIs.
 *
 * Used by the content script for caching service data across page navigations.
 *
 * Storage pattern: explicit conditionals, no fallback logic.
 * - If data is absent: return undefined (caller decides what to do)
 * - If data is present: return it as-is
 */

import { Service } from '../types';
import { storage } from '../browser-api';

/**
 * Internal storage data structure with timestamp
 */
interface StorageDataWithTimestamp {
  services: Service[];
  timestamp: number;
}

/**
 * Saves services to browser.storage.local and, best-effort, to localStorage.
 * localStorage is an optional fast cache: quota or security failures do not break persistence.
 * @param services - Array of services to save
 */
export function saveServicesToStorage(services: Service[]): void {
  const data: StorageDataWithTimestamp = {
    services: services,
    timestamp: Date.now()
  };

  storage.local.set({ cachedServices: data }).catch((err: Error) => {
    console.error('AWS Favorites Quickbar: Error saving to browser.storage', err);
  });

  try {
    localStorage.setItem('awsFavoritesQuickbar_services', JSON.stringify(data));
  } catch (err) {
    console.warn('AWS Favorites Quickbar: localStorage cache unavailable', err);
  }
}

/**
 * Loads services from browser.storage.local, falling back to the localStorage cache.
 *
 * browser.storage.local is authoritative because it is also what the popup reads;
 * localStorage is only a fallback for contexts where the extension storage is empty.
 *
 * @returns Promise resolving to an array of services, or undefined if no valid cached data exists
 */
export async function loadServicesFromStorage(): Promise<Service[] | undefined> {
  try {
    const result = await storage.local.get(['cachedServices']);
    if (result?.cachedServices?.services && Array.isArray(result.cachedServices.services)) {
      return result.cachedServices.services as Service[];
    }
  } catch (err) {
    console.warn(
      'AWS Favorites Quickbar: extension storage unavailable, using localStorage cache',
      err
    );
  }

  return loadLocalStorageServices();
}

/**
 * Reads the legacy localStorage cache. Returns undefined on missing or malformed data.
 */
function loadLocalStorageServices(): Service[] | undefined {
  try {
    const stored = localStorage.getItem('awsFavoritesQuickbar_services');

    if (stored === null) {
      return undefined;
    }

    const data = JSON.parse(stored) as StorageDataWithTimestamp;

    if (!data || !data.services || !Array.isArray(data.services)) {
      return undefined;
    }

    return data.services;
  } catch {
    return undefined;
  }
}

/**
 * Loads user-configured favorites from browser.storage.sync.
 *
 * Returns undefined if no favorites have been saved yet (first launch).
 * Returns the stored array if favorites exist (returning user).
 *
 * @returns Promise resolving to array of service IDs, or undefined if not yet initialized
 * @throws Error if storage access fails
 */
export async function loadUserFavorites(): Promise<string[] | undefined> {
  const result = await storage.sync.get(['userFavorites']);

  if (result.userFavorites === undefined) {
    return undefined;
  }

  return result.userFavorites as string[];
}
