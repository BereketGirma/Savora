#!/bin/sh
# Compiles expo-sqlite's vendored SQLCipher (the build the iOS app ships, CommonCrypto backend)
# and runs check.c against it. macOS only. Usage: sh scripts/sqlcipher-backup-check/run.sh
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SRC="$ROOT/node_modules/expo-sqlite/vendor/sqlcipher"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

cc -O1 -w -I"$SRC" \
  -DSQLITE_HAS_CODEC=1 -DSQLCIPHER_CRYPTO_CC -DSQLITE_TEMP_STORE=2 \
  -DSQLITE_EXTRA_INIT=sqlcipher_extra_init -DSQLITE_EXTRA_SHUTDOWN=sqlcipher_extra_shutdown \
  -DNDEBUG -o "$WORK/check" "$ROOT/scripts/sqlcipher-backup-check/check.c" "$SRC/sqlite3.c" \
  -framework Security -framework CoreFoundation

"$WORK/check" "$WORK"
