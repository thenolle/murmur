import type { ArchetypeName } from './archetypes.ts'
import type { BodyAnchorName } from './types.ts'

export type Anchor = { x: number; y: number; size: number }
export type Anchors = Record<BodyAnchorName, Anchor>

const a = (x: number, y: number, size: number): Anchor => ({ x, y, size })

export const defaultAnchors: Record<ArchetypeName, Anchors> = {
  songbird: { head: a(69.2, 39.6, 24.1), eyes: a(72.9, 38.1, 10.9), beak: a(83.1, 41, 12.7), neck: a(68, 51, 26.5), body: a(55.6, 57.1, 48.3), wing: a(54.4, 59, 27.9), tail: a(24.4, 68.5, 30.7), feet: a(58.2, 83.5, 31.4) },
  corvid: { head: a(67.5, 44, 21.6), eyes: a(70.7, 42.7, 9.7), beak: a(81.8, 45.3, 15.1), neck: a(66.4, 54.2, 23.8), body: a(54.1, 59.3, 45.4), wing: a(52.9, 60.9, 27.3), tail: a(24.1, 69.3, 29.7), feet: a(56.3, 84.3, 29.5) },
  raptor: { head: a(69.2, 33.3, 22.5), eyes: a(72.5, 32, 10.1), beak: a(82.6, 34.7, 13.1), neck: a(68, 44, 24.8), body: a(56.2, 55.4, 50), wing: a(54.6, 57.4, 35.8), tail: a(24.3, 71.2, 35.8), feet: a(58.8, 83.7, 32.5) },
  owl: { head: a(56.8, 34.9, 31.4), eyes: a(61.5, 33, 14.1), beak: a(71.3, 36.8, 7.8), neck: a(55.2, 49.8, 34.5), body: a(50, 59.3, 38.1), wing: a(48.9, 61.4, 24.6), tail: a(30.6, 71.3, 17.2), feet: a(52.2, 84.1, 24.8) },
  waterfowl: { head: a(65.9, 46.3, 19.7), eyes: a(68.9, 45.1, 8.9), beak: a(80.6, 47.5, 17.4), neck: a(65, 55.7, 21.7), body: a(46.7, 65.3, 53.4), wing: a(45.3, 66.9, 29.3), tail: a(18.6, 70.9, 15.3), feet: a(49, 83.7, 34.7) },
  wader: { head: a(55.3, 24.3, 12.3), eyes: a(57.2, 23.5, 5.6), beak: a(68.2, 25, 19), neck: a(54.7, 30.1, 13.6), body: a(42.8, 50.9, 30.4), wing: a(41.9, 51.9, 18.8), tail: a(27, 57.9, 11.5), feet: a(44.6, 84.5, 19.8) },
  seabird: { head: a(67.4, 51.3, 18.1), eyes: a(70.1, 50.2, 8.1), beak: a(81.3, 52.4, 16.9), neck: a(66.5, 59.9, 19.9), body: a(51.5, 66.1, 49.7), wing: a(49.9, 67.6, 34.8), tail: a(21.8, 73.9, 23.6), feet: a(53.8, 84.2, 32.3) },
  penguin: { head: a(53.5, 37, 17), eyes: a(56.1, 36, 7.7), beak: a(64.2, 38.1, 11), neck: a(52.7, 45.1, 18.7), body: a(48.8, 62.8, 28), wing: a(47.9, 65, 19.8), tail: a(35.8, 71.2, 7.7), feet: a(50.8, 84.5, 18.2) },
  parrot: { head: a(62.3, 30.7, 21.8), eyes: a(65.5, 29.4, 9.8), beak: a(74.6, 32, 10.9), neck: a(61.2, 41, 24), body: a(55, 52.4, 34.9), wing: a(53.8, 54.4, 26.4), tail: a(31.2, 70.9, 37.2), feet: a(57.2, 74.6, 22.7) },
  hummingbird: { head: a(52.1, 62.8, 14.9), eyes: a(54.3, 61.9, 6.7), beak: a(71.4, 63.7, 31.1), neck: a(51.4, 69.8, 16.3), body: a(42.6, 70.6, 29.7), wing: a(41.2, 71.6, 29.7), tail: a(22.9, 75.2, 17.8), feet: a(45.3, 83.3, 19.3) },
  gamebird: { head: a(73.5, 32.5, 17.5), eyes: a(76.1, 31.5, 7.9), beak: a(83.7, 33.6, 10.6), neck: a(72.6, 40.8, 19.3), body: a(58.8, 53.6, 50), wing: a(57.5, 55.7, 27.5), tail: a(25.3, 67.2, 35.8), feet: a(61.2, 83.7, 32.5) },
  runner: { head: a(60.3, 23.4, 10.3), eyes: a(61.9, 22.8, 4.6), beak: a(67.8, 24, 9.5), neck: a(59.8, 28.3, 11.4), body: a(47.9, 53.5, 32.7), wing: a(47.5, 54.8, 8.5), tail: a(31.8, 60.8, 10.4), feet: a(49.6, 85.1, 21.2) }
}