import type { ArtManifest } from '../art/scan.ts'
import type { Individual } from '../birds/assign.ts'
import { individualFor } from '../birds/assign.ts'
import type { Db } from '../db/database.ts'
import { composeAvatar } from './compose.ts'
import type { AvatarView } from './types.ts'
import { loadout } from './wardrobe.ts'

export function previewAvatar(art: ArtManifest, speciesId: string, family: string, individual: Individual, label: string): AvatarView {
  return composeAvatar(art, {
    speciesId, family, label, birdIndex: individual.index, hue: individual.hue, lightness: individual.lightness, equipped: []
  })
}

export function avatarForUser(db: Db, art: ArtManifest, userId: string): AvatarView | null {
  const row = db.get<{ speciesId: string; birdIndex: number; name: string; family: string }>(
    `SELECT p.species_id AS speciesId, p.bird_index AS birdIndex, p.display_name AS name, s.family
     FROM profiles p JOIN species s ON s.id = p.species_id WHERE p.user_id = ?`,
    userId
  )
  if (!row) return null
  const individual = individualFor(row.speciesId, row.birdIndex)
  return composeAvatar(art, {
    speciesId: row.speciesId,
    family: row.family,
    label: row.name,
    birdIndex: row.birdIndex,
    hue: individual.hue,
    lightness: individual.lightness,
    equipped: loadout(db, userId).map((item) => item.id)
  })
}