/**
 * Popup initialization must surface settings-read failures instead of rejecting.
 */

vi.mock('../../src/popup/storage', () => ({
  loadUserFavorites: vi.fn().mockResolvedValue(undefined),
  loadCachedServices: vi.fn().mockResolvedValue(undefined),
  loadMaxServices: vi.fn().mockRejectedValue(new Error('storage unavailable')),
  saveMaxServices: vi.fn().mockResolvedValue(undefined),
  loadVisualMode: vi.fn().mockResolvedValue(undefined),
  saveVisualMode: vi.fn().mockResolvedValue(undefined),
  loadCodePipelineHoverPreference: vi.fn().mockResolvedValue(undefined),
  saveCodePipelineHoverPreference: vi.fn().mockResolvedValue(undefined),
  loadCodePipelineHoverDelay: vi.fn().mockResolvedValue(undefined),
  saveCodePipelineHoverDelay: vi.fn().mockResolvedValue(undefined),
  saveFavoriteOrder: vi.fn().mockResolvedValue([])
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

function setupPopupDOM(): void {
  document.body.innerHTML = `
    <div class="container">
      <input type="text" id="searchInput" />
      <div id="pinningNote" style="display: none;"></div>
      <input type="number" id="maxServicesInput" value="10" />
      <select id="visualModeSelect"><option value="light">Light</option></select>
      <div id="serviceList"></div>
      <div id="emptyState" style="display: block;"></div>
      <div id="errorState" style="display: none;">
        <p class="error-message"></p>
        <button id="retryButton">Retry</button>
      </div>
    </div>
  `;
}

describe('popup initialization failure', () => {
  it('shows the error state, hides the empty state and does not reject', async () => {
    setupPopupDOM();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    await import('../../src/popup');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setTimeout(resolve, 50));

    const errorState = document.getElementById('errorState')!;
    const emptyState = document.getElementById('emptyState')!;
    expect(errorState.style.display).toBe('block');
    expect(emptyState.style.display).toBe('none');
    expect(errorState.querySelector('.error-message')?.textContent).toContain('Failed to load');
    expect(document.getElementById('retryButton')).not.toBeNull();
    expect(unhandled).not.toHaveBeenCalled();

    consoleSpy.mockRestore();
    process.off('unhandledRejection', unhandled);
  });
});
