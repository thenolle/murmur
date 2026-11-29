import type { Migration } from '../migrator.ts'

export const economy: Migration = {
  id: 2,
  name: 'economy',
  sql: `
CREATE TABLE cosmetics (
  id TEXT PRIMARY KEY,
  slot TEXT NOT NULL CHECK (slot IN ('hat', 'eyes', 'beak', 'wings', 'tail', 'plumage', 'aura', 'background', 'frame', 'perch', 'trinket')),
  rarity TEXT NOT NULL DEFAULT 'common' CHECK (rarity IN ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  name_key TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  species_id TEXT REFERENCES species(id) ON DELETE CASCADE,
  unlock_rule TEXT CHECK (unlock_rule IS NULL OR json_valid(unlock_rule)),
  available_from INTEGER,
  available_until INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX cosmetics_slot ON cosmetics (slot, rarity);

CREATE TABLE user_cosmetics (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, cosmetic_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE avatar_loadouts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, slot)
) STRICT, WITHOUT ROWID;

CREATE TABLE wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  lifetime_earned INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_earned >= 0),
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE feather_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL CHECK (delta != 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reason TEXT NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX feather_ledger_user ON feather_ledger (user_id, created_at DESC);

CREATE TRIGGER feather_ledger_no_update BEFORE UPDATE ON feather_ledger
BEGIN SELECT RAISE(ABORT, 'feather_ledger is append-only'); END;

CREATE TRIGGER feather_ledger_no_delete BEFORE DELETE ON feather_ledger
WHEN EXISTS (SELECT 1 FROM users WHERE id = old.user_id)
BEGIN SELECT RAISE(ABORT, 'feather_ledger is append-only'); END;

CREATE TABLE shop_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('cosmetic', 'rebirth', 'boost')),
  cosmetic_id TEXT REFERENCES cosmetics(id) ON DELETE CASCADE,
  price INTEGER NOT NULL CHECK (price >= 0),
  stock INTEGER CHECK (stock IS NULL OR stock >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  available_from INTEGER,
  available_until INTEGER,
  created_at INTEGER NOT NULL,
  CHECK ((kind = 'cosmetic') = (cosmetic_id IS NOT NULL))
) STRICT;

CREATE TABLE purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_item_id TEXT NOT NULL REFERENCES shop_items(id),
  price_paid INTEGER NOT NULL CHECK (price_paid >= 0),
  ledger_id TEXT REFERENCES feather_ledger(id),
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX purchases_user ON purchases (user_id, created_at DESC);
`
}