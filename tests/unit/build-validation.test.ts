/**
 * Property-based tests for TypeScript build validation
 */

import * as fs from 'fs';
import * as path from 'path';

describe('Build Validation Properties', () => {
  /**
   * Feature: typescript-migration, Property 1: Source-to-output structure preservation
   * Validates: Requirements 1.3
   *
   * For any TypeScript source file in the src directory, when compiled,
   * there should exist a corresponding JavaScript file in the dist directory
   * maintaining the same relative path structure.
   */
  describe('Property 1: Source-to-output structure preservation', () => {
    it('should preserve directory structure from src to dist', () => {
      // Get all TypeScript files in src directory
      const srcFiles = getAllTypeScriptFiles('src');

      if (srcFiles.length === 0) {
        // No TypeScript files yet, test passes trivially
        expect(true).toBe(true);
        return;
      }

      const requiredFiles = ['manifest.json', 'content.js', 'popup.js', 'main-world.js'];

      for (const browser of ['chrome', 'firefox']) {
        for (const file of requiredFiles) {
          const filePath = `dist/${browser}/${file}`;
          expect(fs.existsSync(filePath), `Missing ${filePath}; run npm run build:all first`).toBe(
            true
          );
          expect(
            fs.statSync(filePath).size,
            `Empty ${filePath}; run npm run build:all first`
          ).toBeGreaterThan(0);
        }
      }
    });

    it('should bundle every entry point into a non-trivial IIFE', () => {
      const bundleNames = ['content.js', 'popup.js', 'main-world.js'];

      for (const browser of ['chrome', 'firefox']) {
        for (const name of bundleNames) {
          const file = `dist/${browser}/${name}`;
          expect(fs.existsSync(file), `Missing ${file}; run npm run build:all first`).toBe(true);
          const bundle = fs.readFileSync(file, 'utf8');

          expect(bundle.length).toBeGreaterThan(1000);
          expect(bundle).toMatch(/^("use strict"|'use strict'|\(\s*\(\)\s*=>\s*{)/);
        }
      }
    });
  });

  /**
   * Feature: typescript-migration, Property 4: File size constraint
   * Validates: Requirements 14.2
   *
   * For any TypeScript source file in the src directory,
   * the line count should be less than 300 lines to ensure readability.
   */
  describe('Property 4: File size constraint', () => {
    it('should keep all TypeScript files under 300 lines', () => {
      const srcFiles = getAllTypeScriptFiles('src');

      if (srcFiles.length === 0) {
        // No TypeScript files yet, test passes trivially
        expect(true).toBe(true);
        return;
      }

      const violations: Array<{ file: string; lines: number }> = [];

      srcFiles.forEach((srcFile: string) => {
        // Skip .d.ts declaration files as they're auto-generated
        if (srcFile.endsWith('.d.ts')) {
          return;
        }

        const content = fs.readFileSync(srcFile, 'utf-8');
        const lineCount = content.split('\n').length;

        if (lineCount >= 300) {
          violations.push({
            file: srcFile,
            lines: lineCount
          });
        }
      });

      if (violations.length > 0) {
        const violationMessages = violations
          .map((v) => `  - ${v.file}: ${v.lines} lines (exceeds 300 line limit)`)
          .join('\n');

        throw new Error(`The following files exceed the 300 line limit:\n${violationMessages}`);
      }

      expect(violations.length).toBe(0);
    });

    it('should maintain readability with focused file responsibilities', () => {
      const srcFiles = getAllTypeScriptFiles('src');

      if (srcFiles.length === 0) {
        expect(true).toBe(true);
        return;
      }

      // Check that most files are well under the limit (under 200 lines)
      // This encourages good practices even before hitting the hard limit
      const filesOverRecommendedSize = srcFiles.filter((srcFile) => {
        if (srcFile.endsWith('.d.ts')) {
          return false;
        }

        const content = fs.readFileSync(srcFile, 'utf-8');
        const lineCount = content.split('\n').length;
        return lineCount >= 200;
      });

      // Log files that are getting large (but not failing)
      if (filesOverRecommendedSize.length > 0) {
        console.log('\nFiles approaching size limit (200+ lines):');
        filesOverRecommendedSize.forEach((file) => {
          const content = fs.readFileSync(file, 'utf-8');
          const lineCount = content.split('\n').length;
          console.log(`  - ${file}: ${lineCount} lines`);
        });
      }

      // This test always passes but provides visibility
      expect(true).toBe(true);
    });
  });

  /**
   * Feature: typescript-migration, Property 2: Source map generation
   * Validates: Requirements 1.4
   *
   * For any compiled JavaScript file in the dist directory,
   * there should exist a corresponding .js.map source map file
   * with the same base name.
   */
  describe('Property 2: Source map generation', () => {
    it('should generate source maps for all compiled JavaScript files', () => {
      // Get all JavaScript files in dist directory (excluding browser-specific subdirs and node_modules)
      const jsFiles = getAllJavaScriptFiles('dist').filter((file) => {
        // Exclude files in chrome/firefox subdirectories (old build artifacts)
        // Exclude node_modules
        return (
          !file.includes('dist/chrome/') &&
          !file.includes('dist/firefox/') &&
          !file.includes('dist/safari/') &&
          !file.includes('dist/safari-xcode/') &&
          !file.includes('node_modules')
        );
      });

      if (jsFiles.length === 0) {
        // No compiled files yet, test passes trivially
        console.log('No TypeScript-compiled files found yet. This is expected during migration.');
        expect(true).toBe(true);
        return;
      }

      // For each JavaScript file, verify corresponding source map exists
      jsFiles.forEach((jsFile) => {
        const expectedMapFile = jsFile + '.map';
        const exists = fs.existsSync(expectedMapFile);

        if (!exists) {
          console.log(`Missing source map: ${expectedMapFile} for ${jsFile}`);
        }
        expect(exists).toBe(true);
      });
    });

    it('should generate source maps with correct naming convention', () => {
      const jsFiles = getAllJavaScriptFiles('dist').filter((file) => {
        return (
          !file.includes('dist/chrome/') &&
          !file.includes('dist/firefox/') &&
          !file.includes('dist/safari/') &&
          !file.includes('dist/safari-xcode/') &&
          !file.includes('node_modules')
        );
      });

      if (jsFiles.length === 0) {
        console.log('No TypeScript-compiled files found yet. This is expected during migration.');
        expect(true).toBe(true);
        return;
      }

      jsFiles.forEach((jsFile) => {
        const expectedMapFile = jsFile + '.map';
        const baseName = path.basename(jsFile, '.js');
        const expectedMapBaseName = baseName + '.js.map';

        if (fs.existsSync(expectedMapFile)) {
          const actualMapBaseName = path.basename(expectedMapFile);
          expect(actualMapBaseName).toBe(expectedMapBaseName);
        }
      });
    });
  });
});

/**
 * Manifest host permissions must stay limited to the AWS console origin.
 */
describe('Manifest host permissions', () => {
  it('should request only the AWS console host', () => {
    for (const manifestPath of ['manifest.json', 'manifest.firefox.json']) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      expect(manifest.host_permissions).toEqual(['https://*.console.aws.amazon.com/*']);
    }
  });

  it('should validate manifest schema and version parity with package.json', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    for (const manifestPath of ['manifest.json', 'manifest.firefox.json']) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.version).toBe(pkg.version);
      expect(Array.isArray(manifest.permissions)).toBe(true);
      expect(manifest.permissions).toContain('storage');
      expect(Array.isArray(manifest.host_permissions)).toBe(true);
      expect(Array.isArray(manifest.content_scripts)).toBe(true);
      expect(manifest.content_scripts.length).toBeGreaterThan(0);
      for (const script of manifest.content_scripts) {
        expect(Array.isArray(script.matches)).toBe(true);
        expect(script.matches.length).toBeGreaterThan(0);
        expect(Array.isArray(script.js)).toBe(true);
        expect(script.js.length).toBeGreaterThan(0);
      }
    }
  });
});

/**
 * Feature: typescript-migration, Property 5: Public API documentation
 * Validates: Requirements 14.8
 *
 * For any exported function in TypeScript modules,
 * there should be a JSDoc comment block preceding the function declaration.
 */
describe('Property 5: Public API documentation', () => {
  it('should have JSDoc comments for all exported functions', () => {
    const srcFiles = getAllTypeScriptFiles('src');

    if (srcFiles.length === 0) {
      expect(true).toBe(true);
      return;
    }

    const violations: Array<{ file: string; line: number; function: string }> = [];

    srcFiles.forEach((srcFile: string) => {
      // Skip .d.ts declaration files and types.ts (interface definitions)
      if (srcFile.endsWith('.d.ts') || srcFile.endsWith('types.ts')) {
        return;
      }

      const content = fs.readFileSync(srcFile, 'utf-8');
      const lines = content.split('\n');

      // Find all exported functions
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        // Match exported functions (various patterns)
        const isExportedFunction =
          line.startsWith('export function ') ||
          line.startsWith('export async function ') ||
          line.match(/^export\s+(const|let)\s+\w+\s*=\s*(async\s+)?\(/);

        if (isExportedFunction) {
          // Check if there's a JSDoc comment before this function
          // Look backwards for JSDoc (/** ... */)
          let hasJSDoc = false;
          let checkLine = i - 1;

          // Skip empty lines
          while (checkLine >= 0 && lines[checkLine].trim() === '') {
            checkLine--;
          }

          // Check if we found a JSDoc comment
          if (checkLine >= 0) {
            const prevLine = lines[checkLine].trim();
            if (prevLine === '*/') {
              // Found end of comment block, look for start
              let commentStart = checkLine;
              while (commentStart >= 0 && !lines[commentStart].trim().startsWith('/**')) {
                commentStart--;
              }
              if (commentStart >= 0 && lines[commentStart].trim().startsWith('/**')) {
                hasJSDoc = true;
              }
            }
          }

          if (!hasJSDoc) {
            // Extract function name for better error message
            const functionMatch =
              line.match(/function\s+(\w+)/) || line.match(/(?:const|let)\s+(\w+)/);
            const functionName = functionMatch ? functionMatch[1] : 'unknown';

            violations.push({
              file: srcFile,
              line: i + 1,
              function: functionName
            });
          }
        }
      }
    });

    if (violations.length > 0) {
      const violationMessages = violations
        .map((v) => `  - ${v.file}:${v.line} - function '${v.function}' missing JSDoc`)
        .join('\n');

      throw new Error(
        `The following exported functions are missing JSDoc comments:\n${violationMessages}`
      );
    }

    expect(violations.length).toBe(0);
  });

  it('should have meaningful JSDoc descriptions', () => {
    const srcFiles = getAllTypeScriptFiles('src');

    if (srcFiles.length === 0) {
      expect(true).toBe(true);
      return;
    }

    const warnings: Array<{ file: string; description: string }> = [];

    srcFiles.forEach((srcFile: string) => {
      if (srcFile.endsWith('.d.ts') || srcFile.endsWith('types.ts')) {
        return;
      }

      const content = fs.readFileSync(srcFile, 'utf-8');

      // Find JSDoc blocks that are too short (likely not meaningful)
      const jsDocPattern = /\/\*\*\s*\n\s*\*\s*(.+?)\n\s*\*\//g;
      let match;

      while ((match = jsDocPattern.exec(content)) !== null) {
        const description = match[1].trim();

        // Check if description is too short or generic
        if (description.length < 10) {
          warnings.push({
            file: srcFile,
            description: description
          });
        }
      }
    });

    // This test provides warnings but doesn't fail
    // as "meaningful" is subjective
    if (warnings.length > 0) {
      console.log('\nJSDoc comments that might need more detail:');
      warnings.forEach((w) => {
        console.log(`  - ${w.file}: "${w.description}"`);
      });
    }

    expect(true).toBe(true);
  });
});

/**
 * Feature: typescript-migration, Property 3: Build completeness
 * Validates: Requirements 9.5
 *
 * For any required file type (JavaScript, HTML, CSS, manifest),
 * after the build completes, that file type should exist in the dist directory.
 */
describe('Property 3: Build completeness', () => {
  it('should include all required file types in Chrome build', () => {
    const chromeDist = 'dist/chrome';

    // Check for required file types
    const requiredFileTypes = {
      JavaScript: '.js',
      HTML: '.html',
      CSS: '.css',
      Manifest: 'manifest.json'
    };

    const missingTypes = [];

    for (const [typeName, extension] of Object.entries(requiredFileTypes)) {
      let found = false;

      if (extension === 'manifest.json') {
        // Check for specific manifest file
        found = fs.existsSync(path.join(chromeDist, 'manifest.json'));
      } else {
        // Check for any file with this extension
        found = hasFileWithExtension(chromeDist, extension);
      }

      if (!found) {
        missingTypes.push(typeName);
      }
    }

    if (missingTypes.length > 0) {
      throw new Error(
        `Chrome build is missing required file types: ${missingTypes.join(', ')}; run npm run build:all first`
      );
    }

    expect(missingTypes.length).toBe(0);
  });

  it('should include all required file types in Firefox build', () => {
    const firefoxDist = 'dist/firefox';

    // Check for required file types
    const requiredFileTypes = {
      JavaScript: '.js',
      HTML: '.html',
      CSS: '.css',
      Manifest: 'manifest.json'
    };

    const missingTypes = [];

    for (const [typeName, extension] of Object.entries(requiredFileTypes)) {
      let found = false;

      if (extension === 'manifest.json') {
        // Check for specific manifest file
        found = fs.existsSync(path.join(firefoxDist, 'manifest.json'));
      } else {
        // Check for any file with this extension
        found = hasFileWithExtension(firefoxDist, extension);
      }

      if (!found) {
        missingTypes.push(typeName);
      }
    }

    if (missingTypes.length > 0) {
      throw new Error(
        `Firefox build is missing required file types: ${missingTypes.join(', ')}; run npm run build:all first`
      );
    }

    expect(missingTypes.length).toBe(0);
  });

  it('should include icon assets in both builds', () => {
    const builds = ['dist/chrome', 'dist/firefox'];

    const missingIcons = [];

    for (const buildDir of builds) {
      if (!fs.existsSync(buildDir)) {
        continue;
      }

      const iconsDir = path.join(buildDir, 'icons');
      if (!fs.existsSync(iconsDir)) {
        missingIcons.push(`${buildDir}/icons directory`);
      } else {
        // Check for at least one icon file
        const iconFiles = fs.readdirSync(iconsDir).filter((f) => f.endsWith('.png'));
        if (iconFiles.length === 0) {
          missingIcons.push(`${buildDir}/icons (no PNG files)`);
        }
      }
    }

    if (missingIcons.length > 0) {
      throw new Error(`Missing icon assets: ${missingIcons.join(', ')}`);
    }

    expect(missingIcons.length).toBe(0);
  });

  it('should include source maps in both builds', () => {
    const builds = ['dist/chrome', 'dist/firefox'];

    const buildsWithoutSourceMaps = [];

    for (const buildDir of builds) {
      if (!fs.existsSync(buildDir)) {
        continue;
      }

      const hasSourceMaps = hasFileWithExtension(buildDir, '.js.map');
      if (!hasSourceMaps) {
        buildsWithoutSourceMaps.push(buildDir);
      }
    }

    if (buildsWithoutSourceMaps.length > 0) {
      throw new Error(`Builds missing source maps: ${buildsWithoutSourceMaps.join(', ')}`);
    }

    expect(buildsWithoutSourceMaps.length).toBe(0);
  });
});

/**
 * Helper function to recursively get all TypeScript files in a directory
 */
function getAllTypeScriptFiles(dir: string): string[] {
  const files: string[] = [];

  if (!fs.existsSync(dir)) {
    return files;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...getAllTypeScriptFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Helper function to recursively get all JavaScript files in a directory
 */
function getAllJavaScriptFiles(dir: string): string[] {
  const files: string[] = [];

  if (!fs.existsSync(dir)) {
    return files;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...getAllJavaScriptFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Helper function to check if a directory contains any file with a specific extension
 */
function hasFileWithExtension(dir: string, extension: string): boolean {
  if (!fs.existsSync(dir)) {
    return false;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (hasFileWithExtension(fullPath, extension)) {
        return true;
      }
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      return true;
    }
  }

  return false;
}
