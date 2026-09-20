#!/usr/bin/env bash
# Builds a portable, CPU-only whisper-server into build/bin/, the copy Voxa bundles in its packages
# and finds when run from source. Usage: npm run build:engine
#
# Needs git, cmake and a C/C++ toolchain (Debian/Ubuntu: sudo apt install build-essential cmake git).
# Env: WHISPER_CPP_TAG (default below), JOBS (parallel build jobs).
set -euo pipefail

TAG="${WHISPER_CPP_TAG:-v1.9.4}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/build/whisper.cpp"
OUT="$ROOT/build/bin"
JOBS="${JOBS:-$( (nproc || sysctl -n hw.ncpu) 2>/dev/null || echo 4 )}"

if [ ! -d "$SRC/.git" ]; then
  git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp "$SRC"
else
  echo "Using existing checkout in $SRC (delete it to fetch $TAG again)"
fi

FLAGS=(
  -DCMAKE_BUILD_TYPE=Release
  -DBUILD_SHARED_LIBS=OFF        # one self-contained executable
  -DGGML_NATIVE=OFF              # no -march=native: the binary must run on other people's CPUs
  -DWHISPER_BUILD_TESTS=OFF
  -DWHISPER_BUILD_EXAMPLES=ON
  -DWHISPER_BUILD_SERVER=ON
)
case "$(uname -s)" in
  Linux)  FLAGS+=(-DCMAKE_EXE_LINKER_FLAGS="-static-libstdc++ -static-libgcc") ;;
  Darwin) FLAGS+=(-DGGML_METAL_EMBED_LIBRARY=ON) ;; # Metal shaders inside the binary, not a loose file
esac

cmake -S "$SRC" -B "$SRC/build" "${FLAGS[@]}"
cmake --build "$SRC/build" --config Release --target whisper-server -j "$JOBS"

mkdir -p "$OUT"
cp "$SRC/build/bin/whisper-server" "$OUT/whisper-server"
echo "Built $OUT/whisper-server ($TAG)"
