export const archetypeNames = [
  'songbird', 'corvid', 'raptor', 'owl', 'waterfowl', 'wader',
  'seabird', 'penguin', 'parrot', 'hummingbird', 'gamebird', 'runner'
] as const

export type ArchetypeName = (typeof archetypeNames)[number]

const familyShapes: Record<string, ArchetypeName> = {
  Corvidae: 'corvid', Sturnidae: 'corvid', Artamidae: 'corvid',
  Accipitridae: 'raptor', Falconidae: 'raptor', Cathartidae: 'raptor', Pandionidae: 'raptor',
  Strigidae: 'owl', Tytonidae: 'owl',
  Anatidae: 'waterfowl', Gaviidae: 'waterfowl', Podicipedidae: 'waterfowl', Rallidae: 'waterfowl', Phalacrocoracidae: 'waterfowl',
  Ardeidae: 'wader', Ciconiidae: 'wader', Gruidae: 'wader', Threskiornithidae: 'wader', Phoenicopteridae: 'wader',
  Balaenicipitidae: 'wader', Scolopacidae: 'wader', Charadriidae: 'wader', Haematopodidae: 'wader',
  Recurvirostridae: 'wader', Scopidae: 'wader',
  Laridae: 'seabird', Sulidae: 'seabird', Procellariidae: 'seabird', Stercorariidae: 'seabird', Diomedeidae: 'seabird',
  Oceanitidae: 'seabird', Fregatidae: 'seabird', Phaethontidae: 'seabird', Pelecanidae: 'seabird',
  Spheniscidae: 'penguin', Alcidae: 'penguin',
  Psittacidae: 'parrot', Cacatuidae: 'parrot', Psittaculidae: 'parrot', Strigopidae: 'parrot',
  Trochilidae: 'hummingbird',
  Phasianidae: 'gamebird', Odontophoridae: 'gamebird', Numididae: 'gamebird', Columbidae: 'gamebird', Opisthocomidae: 'gamebird',
  Struthionidae: 'runner', Rheidae: 'runner', Casuariidae: 'runner', Apterygidae: 'runner', Sagittariidae: 'runner'
}

export function archetypeFor(family: string): ArchetypeName {
  return familyShapes[family] ?? 'songbird'
}