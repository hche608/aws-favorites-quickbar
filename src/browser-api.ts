/**
 * Browser API abstraction layer for cross-browser compatibility
 *
 * Re-exports the unified storage API; browser detection lives in browser-storage.ts.
 */

export { storage, isSafari } from './browser-storage';
