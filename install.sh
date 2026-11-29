#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
stage=$(mktemp -d)
bundle="$stage/Zote.app"
destination="$HOME/Applications/Zote.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources" "$stage/Art.iconset" "$HOME/Applications"
cache="$HOME/Library/Caches/ZoteBuild"
engine="$cache/transcribe-0.4.2"
mkdir -p "$engine"
if [[ ! -f "$engine/framework.zip" ]]; then
  curl -fL --retry 2 -o "$stage/framework.zip" https://github.com/handy-computer/transcribe.cpp/releases/download/v0.4.2/TranscribeCpp.xcframework.zip
  mv "$stage/framework.zip" "$engine/framework.zip"
fi
printf '%s  %s\n' 650a42ee7836558d3047f328078be2b8a8d4c6e9f6a0a3f4ea145481ad1c1a86 "$engine/framework.zip" | shasum -a 256 -c -
unzip -oq "$engine/framework.zip" -d "$stage"
xc="$stage/TranscribeCpp.xcframework"
frameworks="$xc/macos-arm64_x86_64"
mkdir -p "$bundle/Contents/Frameworks" "$bundle/Contents/Resources/SpeechLicenses"
ditto "$frameworks/CTranscribe.framework" "$bundle/Contents/Frameworks/CTranscribe.framework"
for license in "$xc"/LICENSE*; do cp "$license" "$bundle/Contents/Resources/SpeechLicenses/"; done
revision=7e948f21b7bdbac698d3318db9d350f1096f3b6c
filename=parakeet-unified-en-0.6b-Q8_0.gguf
source="https://huggingface.co/handy-computer/parakeet-unified-en-0.6b-gguf/resolve/$revision"
model="$HOME/.cache/huggingface/hub/models--handy-computer--parakeet-unified-en-0.6b-gguf/snapshots/$revision/$filename"
if [[ ! -f "$model" ]]; then
  model="$cache/$filename"
  if [[ ! -f "$model" ]]; then
    curl -fL --retry 2 -o "$stage/model.gguf" "$source/$filename"
    mv "$stage/model.gguf" "$model"
  fi
fi
printf '%s  %s\n' 4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795 "$model" | shasum -a 256 -c -
cp -cL "$model" "$bundle/Contents/Resources/Parakeet-English.gguf"
for notice in LICENSE NOTICE; do
  curl -fsSL --retry 2 -o "$bundle/Contents/Resources/SpeechLicenses/Parakeet-$notice" "https://huggingface.co/handy-computer/parakeet-unified-en-0.6b-gguf/resolve/843b1b175ace04f5a89d379c79e2518c0d065b25/$notice"
done
swiftc -O -F "$frameworks" -framework CTranscribe -Xlinker -rpath -Xlinker '@executable_path/../Frameworks' Notes.swift Dictation.swift -o "$bundle/Contents/MacOS/CodeNotes"
swift Icon.swift "$stage/art.png"
for dimension in 16 32 128 256 512; do
  sips -z "$dimension" "$dimension" "$stage/art.png" --out "$stage/Art.iconset/icon_${dimension}x${dimension}.png" >/dev/null
  double=$((dimension*2))
  sips -z "$double" "$double" "$stage/art.png" --out "$stage/Art.iconset/icon_${dimension}x${dimension}@2x.png" >/dev/null
done
iconutil -c icns "$stage/Art.iconset" -o "$bundle/Contents/Resources/ZoteIcon.icns"
cp Info.plist "$bundle/Contents/Info.plist"
cp kernel.py "$bundle/Contents/Resources/"
cp -R web "$bundle/Contents/Resources/"
codesign --force --sign - "$bundle/Contents/Frameworks/CTranscribe.framework"
codesign --force --sign - "$bundle"
codesign --verify --deep --strict "$bundle"
if [[ -e "$destination" ]]; then
  [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$destination/Contents/Info.plist")" == local.zain.code-notes ]]
  mv "$destination" "$stage/Previous Zote.app"
fi
if ! mv "$bundle" "$destination" || ! codesign --verify --strict "$destination"; then
  if [[ ! -e "$destination" && -e "$stage/Previous Zote.app" ]]; then
    mv "$stage/Previous Zote.app" "$destination"
  fi
  exit 1
fi
if [[ ! -e "$HOME/Desktop/Zote.app" && ! -L "$HOME/Desktop/Zote.app" ]]; then
  ln -s "$destination" "$HOME/Desktop/Zote.app"
fi
open "$destination"
