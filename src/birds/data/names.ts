import type { Habitat } from '../types.ts'

export const generalNames: readonly string[] = [
  'Pip', 'Nib', 'Dot', 'Tilly', 'Fenn', 'Wick', 'Quill', 'Bram', 'Kit', 'Moss', 'Ember', 'Ash', 'Juniper', 'Sorrel', 'Pebble',
  'Marlow', 'Tamsin', 'Otto', 'Posy', 'Rue', 'Sprig', 'Tuck', 'Bartleby', 'Cosmo', 'Dilly', 'Elsie', 'Gus', 'Hattie', 'Ivo',
  'Jasper', 'Kipper', 'Lulu', 'Mabel', 'Nell', 'Ozzie', 'Pippin', 'Queenie', 'Rufus', 'Sunny', 'Tansy', 'Umber', 'Vesper',
  'Willa', 'Yarrow', 'Zinnia', 'Biscuit', 'Clover', 'Dusty', 'Flint', 'Gwen', 'Hazel', 'Iggy', 'Jinx', 'Koko', 'Lottie',
  'Milo', 'Nutmeg', 'Olive', 'Poppy', 'Ripley', 'Scout', 'Teddy'
]

export const habitatNames: Record<Habitat, readonly string[]> = {
  forest: ['Alder', 'Bracken', 'Hawthorn', 'Hollis', 'Linden', 'Maple', 'Rowan', 'Sycamore', 'Aspen', 'Birch', 'Briar', 'Cedar', 'Elm', 'Fern', 'Hickory', 'Laurel', 'Oakley', 'Thistle', 'Willow', 'Acorn'],
  grassland: ['Barley', 'Meadow', 'Heather', 'Tumble', 'Wheat', 'Hay', 'Buttercup', 'Daisy', 'Fescue', 'Furrow', 'Harvest', 'Oat', 'Rye', 'Sedge', 'Sheaf', 'Timothy', 'Cowslip', 'Gorse', 'Lupin', 'Primrose'],
  wetland: ['Bulrush', 'Cattail', 'Reed', 'Marsh', 'Mire', 'Osier', 'Rushlight', 'Tarn', 'Fen', 'Bog', 'Brook', 'Delta', 'Eddy', 'Lily', 'Mallow', 'Ripple', 'Sedgewick', 'Brackish', 'Puddle', 'Rill'],
  coast: ['Dune', 'Shingle', 'Tide', 'Cove', 'Driftwood', 'Estuary', 'Harbour', 'Kelp', 'Limpet', 'Mussel', 'Sandy', 'Saltmarsh', 'Spindrift', 'Starfish', 'Strand', 'Brine', 'Cockle', 'Lagoon', 'Skerry', 'Barnacle'],
  ocean: ['Abyss', 'Billow', 'Breaker', 'Coral', 'Current', 'Gale', 'Mariner', 'Nautilus', 'Squall', 'Swell', 'Tempest', 'Trident', 'Voyager', 'Wake', 'Zephyr', 'Compass', 'Anchor', 'Beacon', 'Helm', 'Keel'],
  mountain: ['Alpine', 'Cairn', 'Crag', 'Edelweiss', 'Granite', 'Ibex', 'Peak', 'Pinnacle', 'Ridge', 'Scree', 'Summit', 'Tor', 'Vale', 'Boulder', 'Cliff', 'Col', 'Eyrie', 'Fell', 'Gorge', 'Slate'],
  desert: ['Agave', 'Mesa', 'Mirage', 'Oasis', 'Sage', 'Saguaro', 'Sirocco', 'Sunbaked', 'Tumbleweed', 'Wadi', 'Cactus', 'Canyon', 'Cinder', 'Copper', 'Ochre', 'Sienna', 'Sandstone', 'Scorch', 'Terracotta', 'Yucca'],
  urban: ['Alley', 'Awning', 'Bistro', 'Cobble', 'Gable', 'Lamplight', 'Metro', 'Neon', 'Pavement', 'Rooftop', 'Skylight', 'Spire', 'Tram', 'Chimney', 'Cornice', 'Gutter', 'Lantern', 'Plaza', 'Turret', 'Balcony'],
  polar: ['Aurora', 'Floe', 'Frost', 'Glacier', 'Hoar', 'Icicle', 'Permafrost', 'Rime', 'Sleet', 'Snowdrift', 'Tundra', 'Borealis', 'Flurry', 'Glimmer', 'Nordic', 'Polar', 'Snowflake', 'Sterling', 'Whiteout', 'Floeberg'],
  tropical: ['Banyan', 'Bromeliad', 'Canopy', 'Guava', 'Hibiscus', 'Jungle', 'Liana', 'Mango', 'Orchid', 'Papaya', 'Sapodilla', 'Tamarind', 'Vine', 'Bamboo', 'Cacao', 'Fig', 'Frangipani', 'Mahogany', 'Monsoon', 'Palmetto']
}