/*
 * Verifies Savora's encrypted backup SQL against the SQLCipher build the app ships
 * (expo-sqlite's vendored amalgamation). Mirrors packages/finance-db/src/backup.ts:
 * statements, bound parameters, and order. Run with ./run.sh; it prints PASS/FAIL per check
 * and exits non-zero on any failure.
 *
 * Uses only fictional data. Writes temporary files under the directory given as argv[1].
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sqlite3.h"

/* expo-sqlite prefixes every SQLite symbol with "ex" to avoid clashing with system SQLite. */
#define sqlite3_stmt exsqlite3_stmt
#define sqlite3_open exsqlite3_open
#define sqlite3_close exsqlite3_close
#define sqlite3_exec exsqlite3_exec
#define sqlite3_free exsqlite3_free
#define sqlite3_errmsg exsqlite3_errmsg
#define sqlite3_prepare_v2 exsqlite3_prepare_v2
#define sqlite3_bind_text exsqlite3_bind_text
#define sqlite3_step exsqlite3_step
#define sqlite3_finalize exsqlite3_finalize
#define sqlite3_column_int64 exsqlite3_column_int64
#define sqlite3_column_text exsqlite3_column_text

static int failures = 0;
static char dir[1024];

static void check(int ok, const char *name) {
  printf("%s  %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok) failures++;
}

static void path(char *out, const char *file) { snprintf(out, 2048, "%s/%s", dir, file); }

static int exec(sqlite3 *db, const char *sql) {
  char *err = NULL;
  int rc = sqlite3_exec(db, sql, NULL, NULL, &err);
  if (rc != SQLITE_OK) {
    fprintf(stderr, "    sql error (%s): %s\n", sql, err ? err : "?");
    sqlite3_free(err);
  }
  return rc;
}

/* Runs a statement with up to two text parameters; returns the sqlite result code. */
static int run2(sqlite3 *db, const char *sql, const char *a, const char *b) {
  sqlite3_stmt *st = NULL;
  int rc = sqlite3_prepare_v2(db, sql, -1, &st, NULL);
  if (rc != SQLITE_OK) {
    fprintf(stderr, "    prepare error (%s): %s\n", sql, sqlite3_errmsg(db));
    return rc;
  }
  if (a) sqlite3_bind_text(st, 1, a, -1, SQLITE_TRANSIENT);
  if (b) sqlite3_bind_text(st, 2, b, -1, SQLITE_TRANSIENT);
  do rc = sqlite3_step(st); while (rc == SQLITE_ROW);
  if (rc != SQLITE_DONE) fprintf(stderr, "    step error (%s): %s\n", sql, sqlite3_errmsg(db));
  sqlite3_finalize(st);
  return rc == SQLITE_DONE ? SQLITE_OK : rc;
}

static long long int_query(sqlite3 *db, const char *sql, int *ok) {
  sqlite3_stmt *st = NULL;
  long long v = -1;
  *ok = 0;
  if (sqlite3_prepare_v2(db, sql, -1, &st, NULL) != SQLITE_OK) return v;
  if (sqlite3_step(st) == SQLITE_ROW) {
    v = sqlite3_column_int64(st, 0);
    *ok = 1;
  }
  sqlite3_finalize(st);
  return v;
}

static sqlite3 *open_keyed(const char *file, const char *key_pragma) {
  sqlite3 *db = NULL;
  char p[2048];
  path(p, file);
  if (sqlite3_open(p, &db) != SQLITE_OK) return NULL;
  if (key_pragma) exec(db, key_pragma);
  return db;
}

static int file_contains(const char *file, const char *needle) {
  char p[2048];
  path(p, file);
  FILE *f = fopen(p, "rb");
  if (!f) return -1;
  fseek(f, 0, SEEK_END);
  long n = ftell(f);
  fseek(f, 0, SEEK_SET);
  char *buf = malloc(n);
  fread(buf, 1, n, f);
  fclose(f);
  size_t m = strlen(needle);
  int found = 0;
  for (long i = 0; i + (long)m <= n; i++)
    if (memcmp(buf + i, needle, m) == 0) { found = 1; break; }
  free(buf);
  return found;
}

int main(int argc, char **argv) {
  if (argc < 2) return 2;
  snprintf(dir, sizeof dir, "%s", argv[1]);
  char p_main[2048], p_backup[2048], p_staging[2048];
  path(p_main, "main.db");
  path(p_backup, "backup.savora");
  path(p_staging, "staging.db");

  const char *device_key = "PRAGMA key = \"x'00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'\"";
  const char *device_key_text = "x'00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'";
  /* Quotes and a semicolon prove the passphrase is bound, never spliced into SQL. */
  const char *passphrase = "correct horse 'battery\"; staple";
  int ok;

  /* 1. A keyed "app" database with a marker row and schema version 5. */
  sqlite3 *db = open_keyed("main.db", device_key);
  int_query(db, "PRAGMA cipher_version", &ok); /* returns a row only when SQLCipher is linked */
  check(ok, "SQLCipher is linked (cipher_version present)");
  exec(db, "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  exec(db, "CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;"
           "CREATE TABLE transactions (id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, amount_minor INTEGER NOT NULL) STRICT;"
           "CREATE INDEX transactions_account ON transactions(account_id);"
           "INSERT INTO accounts VALUES ('a1', 'FICTIONAL-MARKER-CHECKING');"
           "INSERT INTO transactions VALUES ('t1', 'a1', -1234);"
           "PRAGMA user_version = 5;");

  /* 2. Export, exactly as backup.ts does. */
  int rc = run2(db, "ATTACH DATABASE ? AS savora_backup KEY ?", p_backup, passphrase);
  check(rc == SQLITE_OK, "export: ATTACH with bound path and passphrase");
  rc = exec(db, "SELECT sqlcipher_export('savora_backup')");
  check(rc == SQLITE_OK, "export: sqlcipher_export into backup");
  exec(db, "PRAGMA savora_backup.user_version = 5");
  exec(db, "PRAGMA savora_backup.application_id = 1396790866");
  rc = exec(db, "DETACH DATABASE savora_backup");
  check(rc == SQLITE_OK, "export: DETACH");
  sqlite3_close(db);

  /* 3. The backup is ciphertext. */
  check(file_contains("backup.savora", "FICTIONAL-MARKER") == 0, "backup file has no plaintext marker");
  check(file_contains("backup.savora", "SQLite format 3") == 0, "backup file has no SQLite header");
  check(file_contains("backup.savora", "CREATE TABLE") == 0, "backup file has no plaintext schema");

  /* 4. Plain SQLite (no key) cannot read it. */
  db = open_keyed("backup.savora", NULL);
  int n = int_query(db, "SELECT count(*) FROM sqlite_master", &ok);
  check(!ok, "backup unreadable without passphrase");
  sqlite3_close(db);

  /* 5. Restore with the WRONG passphrase fails cleanly (on ATTACH or first read). */
  db = open_keyed("main.db", device_key);
  rc = run2(db, "ATTACH DATABASE ? AS savora_restore KEY ?", p_backup, "wrong passphrase here");
  int wrong_failed = rc != SQLITE_OK;
  if (!wrong_failed) {
    int_query(db, "SELECT count(*) FROM savora_restore.sqlite_master", &ok);
    wrong_failed = !ok;
    exec(db, "DETACH DATABASE savora_restore");
  }
  check(wrong_failed, "restore: wrong passphrase is rejected");
  int still = int_query(db, "SELECT count(*) FROM main.accounts", &ok);
  check(ok && still == 1, "restore: main database still usable after wrong passphrase");

  /* 6. Restore with the right passphrase: inspect, then export into a device-keyed staging file. */
  rc = run2(db, "ATTACH DATABASE ? AS savora_restore KEY ?", p_backup, passphrase);
  check(rc == SQLITE_OK, "restore: ATTACH with correct passphrase");
  long long app_id = int_query(db, "PRAGMA savora_restore.application_id", &ok);
  check(ok && app_id == 1396790866, "restore: application_id preserved");
  long long uv = int_query(db, "PRAGMA savora_restore.user_version", &ok);
  check(ok && uv == 5, "restore: user_version preserved");
  sqlite3_stmt *st;
  sqlite3_prepare_v2(db, "PRAGMA savora_restore.quick_check", -1, &st, NULL);
  int qc = sqlite3_step(st) == SQLITE_ROW && strcmp((const char *)sqlite3_column_text(st, 0), "ok") == 0;
  sqlite3_finalize(st);
  check(qc, "restore: quick_check ok");
  n = int_query(db, "SELECT count(*) FROM savora_restore.transactions WHERE amount_minor = -1234", &ok);
  check(ok && n == 1, "restore: data readable");

  rc = run2(db, "ATTACH DATABASE ? AS savora_staging KEY ?", p_staging, device_key_text);
  check(rc == SQLITE_OK, "restore: ATTACH staging with bound raw device key");
  rc = exec(db, "SELECT sqlcipher_export('savora_staging', 'savora_restore')");
  check(rc == SQLITE_OK, "restore: sqlcipher_export(staging, restore)");
  exec(db, "PRAGMA savora_staging.user_version = 5");
  exec(db, "DETACH DATABASE savora_staging");
  exec(db, "DETACH DATABASE savora_restore");
  sqlite3_close(db);

  /* 7. Staging opens with the device key the way the app opens its database. */
  check(file_contains("staging.db", "FICTIONAL-MARKER") == 0, "staging file has no plaintext marker");
  db = open_keyed("staging.db", device_key);
  n = int_query(db, "SELECT count(*) FROM accounts WHERE name = 'FICTIONAL-MARKER-CHECKING'", &ok);
  check(ok && n == 1, "staging: opens with device raw key and has data");
  uv = int_query(db, "PRAGMA user_version", &ok);
  check(ok && uv == 5, "staging: user_version set");
  n = int_query(db, "SELECT count(*) FROM sqlite_master WHERE name = 'transactions_account'", &ok);
  check(ok && n == 1, "staging: indexes copied");
  sqlite3_close(db);

  /* 8. Staging is NOT readable with the backup passphrase (it was re-keyed). */
  db = open_keyed("staging.db", "PRAGMA key = 'correct horse ''battery\"; staple'");
  int_query(db, "SELECT count(*) FROM sqlite_master", &ok);
  check(!ok, "staging: not readable with the backup passphrase");
  sqlite3_close(db);

  printf("%s (%d failure%s)\n", failures ? "FAILED" : "ALL PASSED", failures, failures == 1 ? "" : "s");
  return failures ? 1 : 0;
}
