#!/usr/bin/env bash
set -euo pipefail

# 1. Ensure FFmpeg is available (already pre-installed in this container)
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg not found. Attempting install..."
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update && apt-get install -y ffmpeg
  elif command -v brew >/dev/null 2>&1; then
    brew install ffmpeg
  else
    echo "Please install FFmpeg manually: https://ffmpeg.org/download.html"
    exit 1
  fi
else
  echo "FFmpeg already installed: $(ffmpeg -version | head -n 1)"
fi

# 2. Install official yt-dlp binary into ./bin/yt-dlp
mkdir -p bin
curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp" -o bin/yt-dlp
chmod +x bin/yt-dlp
echo "Installed yt-dlp to ./bin/yt-dlp ($(./bin/yt-dlp --version))"
