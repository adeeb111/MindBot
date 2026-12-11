import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import type { LocalStore, Snapshot } from "./v2.ts";

const maxBytes = 16 * 1024 * 1024;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

/** Node host adapter. Use a private, host-authorized directory and a separate file per trust boundary. */
/** Rows of evidence each lesson or clause depends on. A body that is not valid JSON has none, so a raw write never fails inside a trigger. */
const DEPENDENCY_VIEW = `CREATE VIEW dependency_rows AS
            SELECT m.namespace, json_extract(r.value,'$.source') AS source,
              json_extract(r.value,'$.revision') AS revision, json_extract(r.value,'$.id') AS evidence,
              'lesson' AS kind, l.key AS dependent
            FROM cognitive_memory m, json_each(CASE WHEN json_valid(m.body) THEN m.body ELSE '{}' END,'$.dependencies') l, json_each(l.value) r
            UNION ALL
            SELECT m.namespace, json_extract(c.value,'$.source'), json_extract(c.value,'$.revision'),
              json_extract(c.value,'$.id'), 'clause', json_extract(c.value,'$.id')
            FROM cognitive_memory m, json_each(CASE WHEN json_valid(m.body) THEN m.body ELSE '{}' END,'$.clauses') c;`;

export class SQLiteStore implements LocalStore {
  private readonly db: DatabaseSync;
  private generation: number | undefined;
  private readonly namespace: string;

  constructor(path: string, namespace: string) {
    if (!path || path === ":memory:" || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(namespace)) {
      throw new Error("Invalid database path or namespace");
    }
    this.namespace = namespace;
    this.db = new DatabaseSync(resolve(path));
    try {
      this.db.exec("PRAGMA busy_timeout=2000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; BEGIN IMMEDIATE");
      const version = this.db.prepare("PRAGMA user_version").get()?.user_version;
      if (version === 0) {
        this.db.exec(`
          CREATE TABLE cognitive_memory (
            namespace TEXT PRIMARY KEY,
            generation INTEGER NOT NULL CHECK (generation > 0),
            body TEXT NOT NULL,
            digest TEXT NOT NULL
          ) STRICT;
          PRAGMA user_version=1;
        `);
      } else if (version !== 1 && version !== 2 && version !== 3) {
        throw new Error("Unsupported memory database version");
      }
      if (version === 0 || version === 1) {
        this.db.exec(`
          CREATE TABLE evidence_dependencies (
            namespace TEXT NOT NULL, source TEXT NOT NULL, revision TEXT NOT NULL,
            evidence TEXT NOT NULL, kind TEXT NOT NULL, dependent TEXT NOT NULL,
            PRIMARY KEY(namespace, source, revision, evidence, kind, dependent)
          ) WITHOUT ROWID, STRICT;
          ${DEPENDENCY_VIEW}
          INSERT OR IGNORE INTO evidence_dependencies SELECT * FROM dependency_rows;
          CREATE TRIGGER insert_dependencies AFTER INSERT ON cognitive_memory BEGIN
            INSERT OR IGNORE INTO evidence_dependencies SELECT * FROM dependency_rows WHERE namespace=NEW.namespace;
          END;
          CREATE TRIGGER update_dependencies AFTER UPDATE ON cognitive_memory BEGIN
            DELETE FROM evidence_dependencies WHERE namespace=OLD.namespace;
            INSERT OR IGNORE INTO evidence_dependencies SELECT * FROM dependency_rows WHERE namespace=NEW.namespace;
          END;
          CREATE TRIGGER delete_dependencies AFTER DELETE ON cognitive_memory BEGIN
            DELETE FROM evidence_dependencies WHERE namespace=OLD.namespace;
          END;
          PRAGMA user_version=2;
        `);
      }
      if (version !== 3) this.db.exec(`DROP VIEW IF EXISTS dependency_rows; ${DEPENDENCY_VIEW} PRAGMA user_version=3;`);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  async load(): Promise<Snapshot | null> {
    const row = this.db.prepare(
      "SELECT generation, body, digest FROM cognitive_memory WHERE namespace = ?"
    ).get(this.namespace);
    if (!row) {
      this.generation = 0;
      return null;
    }
    if (typeof row.body !== "string" || Buffer.byteLength(row.body) > maxBytes ||
        row.digest !== digest(row.body) || typeof row.generation !== "number" ||
        !Number.isSafeInteger(row.generation) || row.generation < 1) {
      throw new Error("Invalid cognitive memory record");
    }
    const snapshot = JSON.parse(row.body) as Snapshot;
    this.generation = row.generation;
    return snapshot;
  }

  async save(snapshot: Snapshot): Promise<void> {
    const current = this.generation;
    if (current === undefined) throw new Error("Open the cognitive memory before writing");
    if (current >= Number.MAX_SAFE_INTEGER) throw new Error("Memory generation exhausted");
    const body = JSON.stringify(snapshot);
    if (Buffer.byteLength(body) > maxBytes) throw new Error("Cognitive memory byte budget");
    const checksum = digest(body);
    const result = current === 0
      ? this.db.prepare(
          "INSERT INTO cognitive_memory VALUES (?, 1, ?, ?) ON CONFLICT(namespace) DO NOTHING"
        ).run(this.namespace, body, checksum)
      : this.db.prepare(
          "UPDATE cognitive_memory SET generation = generation + 1, body = ?, digest = ? WHERE namespace = ? AND generation = ?"
        ).run(body, checksum, this.namespace, current);
    if (result.changes !== 1) throw new Error("Stale cognitive memory writer");
    this.generation = current + 1;
  }

  dependents(source: string, revision: string, evidence: string) {
    return this.db.prepare(
      "SELECT kind, dependent FROM evidence_dependencies WHERE namespace=? AND source=? AND revision=? AND evidence=? ORDER BY kind, dependent"
    ).all(this.namespace, source, revision, evidence);
  }

  close(): void {
    this.db.close();
  }
}
