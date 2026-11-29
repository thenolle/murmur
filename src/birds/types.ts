export const diets = ['insects', 'seeds', 'plants', 'fruit', 'nectar', 'fish', 'meat', 'carrion', 'omnivore', 'invertebrates'] as const
export const migrationKinds = ['resident', 'partial', 'short', 'long', 'nomadic', 'pelagic'] as const
export const habitats = ['forest', 'grassland', 'wetland', 'coast', 'ocean', 'mountain', 'desert', 'urban', 'polar', 'tropical'] as const
export const realmCodes = ['PAL', 'NEA', 'NEO', 'AFR', 'IND', 'AUS', 'POL', 'SEA'] as const

export type Diet = (typeof diets)[number]
export type MigrationKind = (typeof migrationKinds)[number]
export type Habitat = (typeof habitats)[number]
export type Realm = (typeof realmCodes)[number]

export function isOneOf<T extends string>(list: readonly T[], value: string | null | undefined): value is T {
  return value !== null && value !== undefined && (list as readonly string[]).includes(value)
}