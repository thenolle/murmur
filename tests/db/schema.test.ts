import { describe, expect, test } from 'bun:test'
import { newId } from '../../src/db/ids.ts'
import { memoryDb, seedPost, seedUser } from '../helpers/db.ts'

describe('schema', () => {
  test('enforces foreign keys', () => {
    const db = memoryDb()
    expect(db.get<{ foreign_keys: number }>('PRAGMA foreign_keys')?.foreign_keys).toBe(1)
    expect(() => db.run('INSERT INTO sessions (id, user_id, created_at, last_used_at, expires_at) VALUES (?, ?, 1, 1, 2)', 's', 'missing')).toThrow()
  })

  test('is strict about column types', () => {
    const db = memoryDb()
    const id = seedUser(db)
    expect(() => db.run('UPDATE users SET created_at = ? WHERE id = ?', 'abc', id)).toThrow()
  })

  test('allows exactly one admin', () => {
    const db = memoryDb()
    seedUser(db, 'admin')
    seedUser(db, 'moderator')
    expect(() => seedUser(db, 'admin')).toThrow()
  })

  test('rejects a quote without a target', () => {
    const db = memoryDb()
    const author = seedUser(db)
    expect(() => seedPost(db, author, 'x', 'quote')).toThrow()
  })

  test('keeps the ledger append-only but lets a user deletion cascade', () => {
    const db = memoryDb()
    const user = seedUser(db)
    const entry = newId()
    db.run('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 5, 1)', user)
    db.run('INSERT INTO feather_ledger (id, user_id, delta, balance_after, reason, created_at) VALUES (?, ?, 5, 5, ?, 1)', entry, user, 'test')
    expect(() => db.run('UPDATE feather_ledger SET delta = 9 WHERE id = ?', entry)).toThrow()
    expect(() => db.run('DELETE FROM feather_ledger WHERE id = ?', entry)).toThrow()
    db.run('DELETE FROM users WHERE id = ?', user)
    expect(db.all('SELECT id FROM feather_ledger')).toHaveLength(0)
  })

  test('refuses a negative wallet', () => {
    const db = memoryDb()
    const user = seedUser(db)
    expect(() => db.run('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, -1, 1)', user)).toThrow()
  })

  test('keeps the audit log append-only', () => {
    const db = memoryDb()
    const id = newId()
    db.run('INSERT INTO audit_log (id, action, created_at) VALUES (?, ?, 1)', id, 'test')
    expect(() => db.run('UPDATE audit_log SET action = ? WHERE id = ?', 'x', id)).toThrow()
    expect(() => db.run('DELETE FROM audit_log WHERE id = ?', id)).toThrow()
  })

  test('indexes post text for full-text search through insert, update and delete', () => {
    const db = memoryDb()
    const author = seedUser(db)
    const post = seedPost(db, author, 'a robin on the fence')
    const search = (term: string) => db.all('SELECT rowid FROM posts_fts WHERE posts_fts MATCH ?', term).length
    expect(search('robin')).toBe(1)
    db.run('UPDATE posts SET body = ? WHERE id = ?', 'a wren in the hedge', post)
    expect(search('robin')).toBe(0)
    expect(search('wren')).toBe(1)
    db.run('DELETE FROM posts WHERE id = ?', post)
    expect(search('wren')).toBe(0)
  })

  test('commits and rolls back transactions, including nested ones', () => {
    const db = memoryDb()
    const user = seedUser(db)
    expect(() => db.transaction((tx) => {
      tx.run('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 1, 1)', user)
      throw new Error('abort')
    })).toThrow('abort')
    expect(db.all('SELECT * FROM wallets')).toHaveLength(0)

    db.transaction((outer) => {
      outer.run('INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 1, 1)', user)
      expect(() => outer.transaction((inner) => {
        inner.run('UPDATE wallets SET balance = 2 WHERE user_id = ?', user)
        throw new Error('inner')
      })).toThrow('inner')
    })
    expect(db.get<{ balance: number }>('SELECT balance FROM wallets')?.balance).toBe(1)
  })
})