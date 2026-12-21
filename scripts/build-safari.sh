#!/bin/bash
set -e

echo "Building for Safari..."

# Bundle with esbuild in production mode
NODE_ENV=production npx tsx scripts/bundle.ts

# Create Safari dist directory
mkdir -p dist/safari

# Copy bundled files and source maps
cp dist/content.js dist/safari/
cp dist/popup.js dist/safari/
cp dist/main-world.js dist/safari/
[ -f "dist/content.js.map" ] && cp dist/content.js.map dist/safari/
[ -f "dist/popup.js.map" ] && cp dist/popup.js.map dist/safari/
[ -f "dist/main-world.js.map" ] && cp dist/main-world.js.map dist/safari/

# Copy static assets (reuses root MV3 manifest.json)
cp manifest.json dist/safari/
cp popup.html dist/safari/
cp popup.css dist/safari/

# Copy only required icons (exclude icon_full.png)
mkdir -p dist/safari/icons
cp icons/icon16.png dist/safari/icons/
cp icons/icon48.png dist/safari/icons/
cp icons/icon128.png dist/safari/icons/

# Copy minified WebExtension polyfill
if [ -f "node_modules/webextension-polyfill/dist/browser-polyfill.min.js" ]; then
  cp node_modules/webextension-polyfill/dist/browser-polyfill.min.js dist/safari/
fi

echo "Safari web extension bundle ready: dist/safari/"

# On macOS, generate Xcode wrapper project and build .app if Xcode is installed (skip with SKIP_XCODE=1)
if [ "${SKIP_XCODE:-0}" != "1" ] && [ "$(uname -s)" = "Darwin" ]; then
  if [ -z "${DEVELOPER_DIR:-}" ] && [ "$(xcode-select -p 2>/dev/null)" = "/Library/Developer/CommandLineTools" ] && [ -d "/Applications/Xcode.app/Contents/Developer" ]; then
    export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
  fi
  if xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
    rm -rf dist/safari-xcode
    xcrun safari-web-extension-converter dist/safari \
      --project-location dist/safari-xcode \
      --app-name "AWS Favorites Quickbar" \
      --bundle-identifier "com.8itspixel.aws-favorites-quickbar" \
      --macos-only \
      --no-open \
      --no-prompt \
      --force

    XCODEPROJ="dist/safari-xcode/AWS Favorites Quickbar/AWS Favorites Quickbar.xcodeproj"
    if [ -d "$XCODEPROJ" ] && xcodebuild -version >/dev/null 2>&1; then
      # safari-web-extension-converter uppercases the app bundle ID from --app-name while keeping --bundle-identifier lowercase on .Extension
      [ -f "$XCODEPROJ/project.xcproj" ] && sed -i '' 's/com\.8itspixel\.AWS-Favorites-Quickbar/com.8itspixel.aws-favorites-quickbar/g' "$XCODEPROJ/project.xcproj"
      xcodebuild \
        -project "$XCODEPROJ" \
        -scheme "AWS Favorites Quickbar" \
        -configuration Release \
        -derivedDataPath dist/safari-xcode/build \
        CODE_SIGN_IDENTITY="-" \
        CODE_SIGNING_REQUIRED=NO \
        build
      echo "Safari macOS app built: dist/safari-xcode/build/Build/Products/Release/AWS Favorites Quickbar.app"
    else
      echo "Xcode build skipped (xcodebuild unavailable); project generated at dist/safari-xcode/"
    fi
  else
    echo "Skipping Xcode wrapper generation: full Xcode (safari-web-extension-converter) is not installed."
  fi
fi
