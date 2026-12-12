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

import { buildUserFavorites, updateIconsInBackground } from '../../../src/quickbar/content-updater';
import { extractIconUrlsFromConsole } from '../../../src/services/icon-extractor';
import { saveServicesToStorage } from '../../../src/utils/storage';
import { injectServices } from '../../../src/quickbar/injector';
import { Service } from '../../../src/types';

describe('updateIconsInBackground', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (injectServices as Mock).mockResolvedValue(true);
  });

  it('backfills a default icon for cached favorites with a null iconUrl', () => {
    const cached: Service = {
      id: 'dynamodb',
      name: 'DynamoDB',
      iconUrl: null,
      consoleUrl: 'https://console.aws.amazon.com/dynamodb/home',
      source: 'recent'
    };

    const favorites = buildUserFavorites(['dynamodb'], { dynamodb: cached }, 'us-east-1');

    expect(favorites).toHaveLength(1);
    expect(favorites[0].iconUrl).not.toBeNull();
  });

  it('does not write storage or re-inject when icon URLs are unchanged', async () => {
    const service: Service = {
      id: 's3',
      name: 'S3',
      iconUrl: 'https://cdn.example.com/s3.svg',
      consoleUrl: 'https://console.aws.amazon.com/s3/home',
      source: 'recent'
    };
    (extractIconUrlsFromConsole as Mock).mockResolvedValue({
      s3: 'https://cdn.example.com/s3.svg'
    });

    updateIconsInBackground([], [service], 10, null);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveServicesToStorage).not.toHaveBeenCalled();
    expect(injectServices).not.toHaveBeenCalled();
  });
});
