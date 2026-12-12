/**
 * Unit tests for background icon updates.
 */

vi.mock('../../../src/services/icon-extractor', () => ({
  extractIconUrlsFromConsole: vi.fn().mockResolvedValue({})
}));

vi.mock('../../../src/utils/storage', () => ({
  saveServicesToStorage: vi.fn()
}));

vi.mock('../../../src/quickbar/injector', () => ({
  injectServices: vi.fn().mockResolvedValue(true)
}));

import { updateIconsInBackground } from '../../../src/quickbar/content-updater';
import { extractIconUrlsFromConsole } from '../../../src/services/icon-extractor';
import { saveServicesToStorage } from '../../../src/utils/storage';
import { injectServices } from '../../../src/quickbar/injector';
import { Service } from '../../../src/types';

describe('updateIconsInBackground', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (injectServices as jest.Mock).mockResolvedValue(true);
  });

  it('does not write storage or re-inject when icon URLs are unchanged', async () => {
    const service: Service = {
      id: 's3',
      name: 'S3',
      iconUrl: 'https://cdn.example.com/s3.svg',
      consoleUrl: 'https://console.aws.amazon.com/s3/home',
      source: 'recent'
    };
    (extractIconUrlsFromConsole as jest.Mock).mockResolvedValue({
      s3: 'https://cdn.example.com/s3.svg'
    });

    updateIconsInBackground([], [service], 10, null);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveServicesToStorage).not.toHaveBeenCalled();
    expect(injectServices).not.toHaveBeenCalled();
  });
});
