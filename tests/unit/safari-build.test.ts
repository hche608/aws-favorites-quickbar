/**
 * Lightweight validation for the dist/safari/ bundle and manifest.
 * Safe to run on Linux CI without Xcode installed.
 */

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

describe('Safari Distribution Validation', () => {
  const safariDistDir = path.resolve(process.cwd(), 'dist/safari');

  beforeAll(() => {
    if (!fs.existsSync(path.join(safariDistDir, 'manifest.json'))) {
      execSync('./scripts/build-safari.sh', {
        cwd: process.cwd(),
        stdio: 'pipe',
        env: { ...process.env, SKIP_XCODE: '1' }
      });
    }
  });

  it('packages all required extension assets in dist/safari/', () => {
    const requiredFiles = [
      'manifest.json',
      'content.js',
      'popup.js',
      'main-world.js',
      'popup.html',
      'popup.css',
      'browser-polyfill.min.js',
      'icons/icon16.png',
      'icons/icon48.png',
      'icons/icon128.png'
    ];

    for (const file of requiredFiles) {
      const filePath = path.join(safariDistDir, file);
      expect(fs.existsSync(filePath), `Missing Safari asset: ${file}`).toBe(true);
      expect(fs.statSync(filePath).size, `Empty Safari asset: ${file}`).toBeGreaterThan(0);
    }
  });

  it('produces a valid MV3 manifest.json for Safari 18+', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(safariDistDir, 'manifest.json'), 'utf8'));

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toContain('storage');
    expect(manifest.host_permissions).toContain('https://*.console.aws.amazon.com/*');
    expect(manifest.action?.default_popup).toBe('popup.html');

    expect(manifest.content_scripts).toHaveLength(2);
    expect(manifest.content_scripts[0].js).toContain('content.js');
    expect(manifest.content_scripts[0].run_at).toBe('document_idle');
    expect(manifest.content_scripts[1].js).toContain('main-world.js');
    expect(manifest.content_scripts[1].world).toBe('MAIN');
    expect(manifest.content_scripts[1].run_at).toBe('document_start');
  });
});
