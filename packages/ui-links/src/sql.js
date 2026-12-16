/**
 * A storage in an SQL table, for SQLite: `node:sqlite`'s `DatabaseSync`,
 * better-sqlite3, or any database with `exec(sql)` and `prepare(sql)`
 * returning statements with `run`, `get` and `all` (the shape both share).
 * Each call is one statement, so it runs inside the caller's transaction.
 */

import { ANY, BREAK, CONTINUE, NULL, constants } from './constants.js';
import {
  addressParts,
  checkAddressParts,
  isAddress,
  linkOf,
  LinksError,
  normalizeQuery,
  notFound,
} from './links.js';

// JSON preserves arbitrary name strings and avoids SQLite's numeric affinity.
const sqlPart = (id) => (typeof id === 'string' ? JSON.stringify(id) : id);
const publicPart = (value) =>
  typeof value === 'string' ? JSON.parse(value) : Number(value);

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Open (and create when missing) the links table of `db`.
 * @param {{ exec(sql: string): unknown, prepare(sql: string): any }} db
 * @param {{ table?: string }} [options]
 */
export function createSqlLinks(db, { table = 'links' } = {}) {
  if (!IDENTIFIER.test(table)) {
    throw new LinksError('bad-request', `Not a table name: ${table}`);
  }
  db.exec(
    `CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY, source INTEGER NOT NULL, target INTEGER NOT NULL);` +
      `CREATE INDEX IF NOT EXISTS ${table}_source ON ${table} (source);` +
      `CREATE INDEX IF NOT EXISTS ${table}_target ON ${table} (target);`
  );
  if (
    !db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((column) => column.name === 'name')
  ) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN name TEXT;`);
  }
  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_name ON ${table} (name);`
  );
  const statements = new Map();
  const statement = (sql) => {
    if (!statements.has(sql)) {
      statements.set(sql, db.prepare(sql));
    }
    return statements.get(sql);
  };
  const idColumn = (id) => (typeof id === 'string' ? 'name' : 'id');
  const has = (id) =>
    isAddress(id) &&
    statement(`SELECT 1 AS found FROM ${table} WHERE ${idColumn(id)} = ?`).get(
      sqlPart(id)
    ) !== undefined;
  /** The WHERE clause and parameters of a query. */
  const where = (query) => {
    const q = normalizeQuery(query);
    const clauses = [];
    const params = [];
    if (typeof q.id === 'number' && q.id !== ANY && q.id < 1) {
      return [' WHERE 0', params];
    }
    for (const [column, value] of [
      [idColumn(q.id), q.id],
      ['source', q.from_id],
      ['target', q.to_id],
    ]) {
      if (value !== ANY) {
        clauses.push(`${column} = ?`);
        params.push(sqlPart(value));
      }
    }
    return [clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '', params];
  };
  return {
    constants,
    namedAddresses: true,
    create() {
      const row = statement(
        `INSERT INTO ${table} (id, source, target) SELECT MAX(COALESCE(MAX(id), 0), 0) + 1, ?, ? FROM ${table} RETURNING id`
      ).get(NULL, NULL);
      return Number(row.id);
    },
    createAt(id) {
      if (!isAddress(id)) {
        throw new LinksError('bad-reference', `Not a link address: ${id}`);
      }
      if (has(id)) {
        throw new LinksError('exists', `Link ${id} exists`);
      }
      const [source, target] = addressParts(id).map(sqlPart);
      if (typeof id === 'string') {
        statement(
          `INSERT INTO ${table} (id, name, source, target) SELECT MIN(COALESCE(MIN(id), 0), 0) - 1, ?, ?, ? FROM ${table}`
        ).run(sqlPart(id), source, target);
      } else {
        statement(
          `INSERT INTO ${table} (id, source, target) VALUES (?, ?, ?)`
        ).run(sqlPart(id), source, target);
      }
      return id;
    },
    update(id, source, target) {
      if (!has(id)) {
        throw notFound(id);
      }
      checkAddressParts(id, source, target);
      statement(
        `UPDATE ${table} SET source = ?, target = ? WHERE ${idColumn(id)} = ?`
      ).run(sqlPart(source), sqlPart(target), sqlPart(id));
      return id;
    },
    delete(id) {
      if (!has(id)) {
        throw notFound(id);
      }
      statement(`DELETE FROM ${table} WHERE ${idColumn(id)} = ?`).run(
        sqlPart(id)
      );
      return id;
    },
    count(query) {
      const [clause, params] = where(query);
      return Number(
        statement(`SELECT COUNT(*) AS n FROM ${table}${clause}`).get(...params)
          .n
      );
    },
    each(handler, query) {
      const [clause, params] = where(query);
      const rows = statement(
        `SELECT id, name, source, target FROM ${table}${clause} ORDER BY name IS NOT NULL, name, id`
      ).all(...params);
      for (const row of rows) {
        const link = linkOf(
          publicPart(row.name ?? row.id),
          publicPart(row.source),
          publicPart(row.target)
        );
        if (handler(link) === BREAK) {
          return BREAK;
        }
      }
      return CONTINUE;
    },
  };
}
