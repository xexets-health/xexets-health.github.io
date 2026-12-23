#!/bin/sh
# Builds "Health Records for Mac" from the committed version, into ~/Applications. Usage: scripts/build-mac.sh [folder]
set -eu
cd "$(dirname "$0")/.."
into=${1:-"$HOME/Applications"}; version=$(git rev-parse --short HEAD)
id=io.github.xexets-health.mac; old="$into/Health Records for Mac.app"
# Never replaces anything but an earlier build of this app.
if [ -e "$old" ] && [ "$(defaults read "$old/Contents/Info.plist" CFBundleIdentifier 2>/dev/null)" != "$id" ]; then echo "$old is another app. Nothing was changed."; exit 1; fi
work=$(mktemp -d "${TMPDIR:-/tmp}/health-records-build.XXXXXX")
app="$work/Health Records.app"; web="$app/Contents/Resources/web"
git archive HEAD | tar -x -C "$work"
node "$work/scripts/stamp.mjs" --check
swift build -c release --product HealthRecords --package-path "$work/mac" --scratch-path "$PWD/mac/.build/app" 2>&1 | grep -E "error|Compiling|Build" || true
mkdir -p "$app/Contents/MacOS" "$web/js" "$web/icons"
cp "$PWD/mac/.build/app/release/HealthRecords" "$app/Contents/MacOS/HealthRecords"
# Only what the app needs. Microsoft's web sign-in isn't: this app has its own.
cp -R "$work/js/." "$web/js"; cp "$work/app.css" "$work/config.js" "$web"; cp "$work"/icons/icon-*.png "$web/icons"
mkdir "$web/vendor"; cp "$work"/vendor/* "$web/vendor"; rm "$web"/vendor/msal-browser-*.js
sed -e '/msal-browser/d' -e '/rel="manifest"/d' -e "s#connect-src https://login.microsoftonline.com #connect-src 'self' #" "$work/index.html" > "$web/index.html"
grep -q "connect-src 'self' https://graph.microsoft.com" "$web/index.html"
client=$(grep -oE '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}' "$work/config.js")
set=$work/icon.iconset; mkdir "$set"
for n in 16 32 128 256; do sips -z $n $n "$work/icons/icon-512.png" --out "$set/icon_${n}x$n.png" >/dev/null; sips -z $((n * 2)) $((n * 2)) "$work/icons/icon-512.png" --out "$set/icon_${n}x$n@2x.png" >/dev/null; done
cp "$work/icons/icon-512.png" "$set/icon_512x512.png"; iconutil -c icns "$set" -o "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>Health Records</string>
<key>CFBundleExecutable</key><string>HealthRecords</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$(git rev-list --count HEAD)</string>
<key>LSMinimumSystemVersion</key><string>26.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.medical</string>
<key>NSHighResolutionCapable</key><true/>
<key>ClientID</key><string>$client</string>
</dict></plist>
PLIST
codesign --force --options runtime --sign - "$app"
mkdir -p "$into"
if [ -e "$old" ]; then mv "$old" "$work/previous.app"; fi
mv "$app" "$old"
echo "Built version $version: $old"
