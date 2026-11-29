import { diets, habitats, isOneOf, migrationKinds, realmCodes } from '../types.ts'
import type { Diet, Habitat, MigrationKind, Realm } from '../types.ts'

export interface RealmLink {
  readonly from: Realm
  readonly to: Realm | null
}

export interface SpeciesRecord {
  readonly id: string
  readonly names: { readonly en: string; readonly fr: string }
  readonly scientificName: string
  readonly family: string
  readonly diet: Diet
  readonly migration: MigrationKind
  readonly habitats: readonly Habitat[]
  readonly realms: readonly RealmLink[]
}

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function realm(code: string, row: string): Realm {
  if (!isOneOf(realmCodes, code)) throw new Error(`Unknown realm "${code}" in: ${row}`)
  return code
}

function parse(row: string): SpeciesRecord {
  const [en, fr, scientificName, family, diet, migration, habitatList, realmList] = row.split('|')
  if (!en || !fr || !scientificName || !family || !diet || !migration || !habitatList || !realmList) {
    throw new Error(`Malformed species row: ${row}`)
  }
  if (!isOneOf(diets, diet)) throw new Error(`Unknown diet "${diet}" in: ${row}`)
  if (!isOneOf(migrationKinds, migration)) throw new Error(`Unknown migration "${migration}" in: ${row}`)
  const parsedHabitats = habitatList.split(',').map((habitat) => {
    if (!isOneOf(habitats, habitat)) throw new Error(`Unknown habitat "${habitat}" in: ${row}`)
    return habitat
  })
  const links = realmList.split(',').map((token): RealmLink => {
    const [from, to] = token.split('>')
    return { from: realm(from ?? '', row), to: to === undefined ? null : realm(to, row) }
  })
  return { id: slugify(en), names: { en, fr }, scientificName, family, diet, migration, habitats: parsedHabitats, realms: links }
}

const rows = `
European Robin|Rouge-gorge familier|Erithacus rubecula|Muscicapidae|insects|partial|forest,urban|PAL
Common Blackbird|Merle noir|Turdus merula|Turdidae|omnivore|partial|forest,urban|PAL
Song Thrush|Grive musicienne|Turdus philomelos|Turdidae|omnivore|partial|forest,urban|PAL
Eurasian Blue Tit|Mésange bleue|Cyanistes caeruleus|Paridae|insects|resident|forest,urban|PAL
Great Tit|Mésange charbonnière|Parus major|Paridae|omnivore|resident|forest,urban|PAL
Eurasian Wren|Troglodyte mignon|Troglodytes troglodytes|Troglodytidae|insects|partial|forest|PAL
House Sparrow|Moineau domestique|Passer domesticus|Passeridae|seeds|resident|urban,grassland|PAL
Eurasian Tree Sparrow|Moineau friquet|Passer montanus|Passeridae|seeds|resident|grassland,urban|PAL,IND
Common Chaffinch|Pinson des arbres|Fringilla coelebs|Fringillidae|seeds|partial|forest|PAL
European Goldfinch|Chardonneret élégant|Carduelis carduelis|Fringillidae|seeds|partial|grassland,urban|PAL
European Greenfinch|Verdier d'Europe|Chloris chloris|Fringillidae|seeds|partial|forest,urban|PAL
Eurasian Bullfinch|Bouvreuil pivoine|Pyrrhula pyrrhula|Fringillidae|seeds|resident|forest|PAL
Common Starling|Étourneau sansonnet|Sturnus vulgaris|Sturnidae|omnivore|partial|grassland,urban|PAL
Eurasian Jay|Geai des chênes|Garrulus glandarius|Corvidae|omnivore|resident|forest|PAL
Eurasian Magpie|Pie bavarde|Pica pica|Corvidae|omnivore|resident|grassland,urban|PAL
Carrion Crow|Corneille noire|Corvus corone|Corvidae|omnivore|resident|grassland,urban|PAL
Rook|Corbeau freux|Corvus frugilegus|Corvidae|omnivore|partial|grassland|PAL
Western Jackdaw|Choucas des tours|Corvus monedula|Corvidae|omnivore|partial|urban,grassland|PAL
Common Raven|Grand Corbeau|Corvus corax|Corvidae|omnivore|resident|mountain,forest|PAL,NEA
Barn Swallow|Hirondelle rustique|Hirundo rustica|Hirundinidae|insects|long|grassland,urban|PAL>AFR,NEA>NEO
Common House Martin|Hirondelle de fenêtre|Delichon urbicum|Hirundinidae|insects|long|urban,mountain|PAL>AFR
Common Swift|Martinet noir|Apus apus|Apodidae|insects|long|urban|PAL>AFR
Eurasian Skylark|Alouette des champs|Alauda arvensis|Alaudidae|seeds|partial|grassland|PAL
White Wagtail|Bergeronnette grise|Motacilla alba|Motacillidae|insects|partial|grassland,wetland,urban|PAL
Dunnock|Accenteur mouchet|Prunella modularis|Prunellidae|insects|partial|forest,urban|PAL
Common Nightingale|Rossignol philomèle|Luscinia megarhynchos|Muscicapidae|insects|long|forest|PAL>AFR
Black Redstart|Rougequeue noir|Phoenicurus ochruros|Muscicapidae|insects|partial|mountain,urban|PAL
European Pied Flycatcher|Gobemouche noir|Ficedula hypoleuca|Muscicapidae|insects|long|forest|PAL>AFR
Eurasian Blackcap|Fauvette à tête noire|Sylvia atricapilla|Sylviidae|omnivore|partial|forest|PAL
Goldcrest|Roitelet huppé|Regulus regulus|Regulidae|insects|partial|forest|PAL
Eurasian Nuthatch|Sittelle torchepot|Sitta europaea|Sittidae|omnivore|resident|forest|PAL
Eurasian Treecreeper|Grimpereau des bois|Certhia familiaris|Certhiidae|insects|resident|forest|PAL
Long-tailed Tit|Mésange à longue queue|Aegithalos caudatus|Aegithalidae|insects|resident|forest|PAL
Common Chiffchaff|Pouillot véloce|Phylloscopus collybita|Phylloscopidae|insects|partial|forest|PAL
Willow Warbler|Pouillot fitis|Phylloscopus trochilus|Phylloscopidae|insects|long|forest|PAL>AFR
Spotted Flycatcher|Gobemouche gris|Muscicapa striata|Muscicapidae|insects|long|forest,grassland|PAL>AFR
Common Cuckoo|Coucou gris|Cuculus canorus|Cuculidae|insects|long|forest,grassland|PAL>AFR
Eurasian Hoopoe|Huppe fasciée|Upupa epops|Upupidae|insects|long|grassland|PAL>AFR
European Bee-eater|Guêpier d'Europe|Merops apiaster|Meropidae|insects|long|grassland|PAL>AFR
Eurasian Golden Oriole|Loriot d'Europe|Oriolus oriolus|Oriolidae|omnivore|long|forest|PAL>AFR
Red-backed Shrike|Pie-grièche écorcheur|Lanius collurio|Laniidae|insects|long|grassland|PAL>AFR
Common Crossbill|Bec-croisé des sapins|Loxia curvirostra|Fringillidae|seeds|nomadic|forest|PAL,NEA
Yellowhammer|Bruant jaune|Emberiza citrinella|Emberizidae|seeds|partial|grassland|PAL
Eurasian Siskin|Tarin des aulnes|Spinus spinus|Fringillidae|seeds|partial|forest|PAL
Hawfinch|Gros-bec casse-noyaux|Coccothraustes coccothraustes|Fringillidae|seeds|partial|forest|PAL
Bohemian Waxwing|Jaseur boréal|Bombycilla garrulus|Bombycillidae|fruit|nomadic|forest|PAL,NEA
White-throated Dipper|Cincle plongeur|Cinclus cinclus|Cinclidae|insects|resident|mountain,wetland|PAL
Fieldfare|Grive litorne|Turdus pilaris|Turdidae|omnivore|partial|forest,grassland|PAL
Eurasian Sparrowhawk|Épervier d'Europe|Accipiter nisus|Accipitridae|meat|partial|forest,urban|PAL
Common Buzzard|Buse variable|Buteo buteo|Accipitridae|meat|partial|forest,grassland|PAL
Red Kite|Milan royal|Milvus milvus|Accipitridae|carrion|partial|grassland,forest|PAL
Common Kestrel|Faucon crécerelle|Falco tinnunculus|Falconidae|meat|partial|grassland,urban|PAL,AFR
Peregrine Falcon|Faucon pèlerin|Falco peregrinus|Falconidae|meat|partial|coast,mountain,urban|PAL,NEA,NEO,AFR,IND,AUS
Barn Owl|Effraie des clochers|Tyto alba|Tytonidae|meat|resident|grassland,urban|PAL,NEA,NEO,AFR,IND,AUS
Tawny Owl|Chouette hulotte|Strix aluco|Strigidae|meat|resident|forest|PAL
Little Owl|Chevêche d'Athéna|Athene noctua|Strigidae|meat|resident|grassland|PAL
Eurasian Eagle-Owl|Grand-duc d'Europe|Bubo bubo|Strigidae|meat|resident|mountain,forest|PAL
Snowy Owl|Harfang des neiges|Bubo scandiacus|Strigidae|meat|nomadic|polar|POL,PAL,NEA
White-tailed Eagle|Pygargue à queue blanche|Haliaeetus albicilla|Accipitridae|fish|partial|coast,wetland|PAL
Osprey|Balbuzard pêcheur|Pandion haliaetus|Pandionidae|fish|long|wetland,coast|PAL>AFR,NEA>NEO
Golden Eagle|Aigle royal|Aquila chrysaetos|Accipitridae|meat|resident|mountain|PAL,NEA
Bald Eagle|Pygargue à tête blanche|Haliaeetus leucocephalus|Accipitridae|fish|partial|wetland,coast|NEA
European Green Woodpecker|Pic vert|Picus viridis|Picidae|insects|resident|forest,grassland|PAL
Great Spotted Woodpecker|Pic épeiche|Dendrocopos major|Picidae|omnivore|resident|forest|PAL
Eurasian Wryneck|Torcol fourmilier|Jynx torquilla|Picidae|insects|long|forest,grassland|PAL>AFR
Common Kingfisher|Martin-pêcheur d'Europe|Alcedo atthis|Alcedinidae|fish|partial|wetland|PAL,IND
Common Wood Pigeon|Pigeon ramier|Columba palumbus|Columbidae|plants|partial|forest,urban|PAL
Eurasian Collared Dove|Tourterelle turque|Streptopelia decaocto|Columbidae|seeds|resident|urban|PAL,IND
European Turtle Dove|Tourterelle des bois|Streptopelia turtur|Columbidae|seeds|long|grassland,forest|PAL>AFR
Rock Dove|Pigeon biset|Columba livia|Columbidae|seeds|resident|urban,coast,mountain|PAL,AFR,IND
Common Pheasant|Faisan de Colchide|Phasianus colchicus|Phasianidae|omnivore|resident|grassland,forest|PAL,IND
Grey Partridge|Perdrix grise|Perdix perdix|Phasianidae|seeds|resident|grassland|PAL
Western Capercaillie|Grand Tétras|Tetrao urogallus|Phasianidae|plants|resident|forest|PAL
Eurasian Woodcock|Bécasse des bois|Scolopax rusticola|Scolopacidae|invertebrates|partial|forest|PAL
Mallard|Canard colvert|Anas platyrhynchos|Anatidae|omnivore|partial|wetland,urban|PAL,NEA
Mute Swan|Cygne tuberculé|Cygnus olor|Anatidae|plants|partial|wetland|PAL
Greylag Goose|Oie cendrée|Anser anser|Anatidae|plants|partial|wetland,grassland|PAL
Barnacle Goose|Bernache nonnette|Branta leucopsis|Anatidae|plants|short|coast,polar|POL>PAL
Common Eider|Eider à duvet|Somateria mollissima|Anatidae|invertebrates|partial|coast|PAL,NEA
Tufted Duck|Fuligule morillon|Aythya fuligula|Anatidae|invertebrates|partial|wetland|PAL
Eurasian Teal|Sarcelle d'hiver|Anas crecca|Anatidae|omnivore|partial|wetland|PAL
Northern Shoveler|Canard souchet|Spatula clypeata|Anatidae|omnivore|partial|wetland|PAL,NEA
Grey Heron|Héron cendré|Ardea cinerea|Ardeidae|fish|partial|wetland|PAL,AFR
Little Egret|Aigrette garzette|Egretta garzetta|Ardeidae|fish|partial|wetland,coast|PAL,AFR,IND,AUS
White Stork|Cigogne blanche|Ciconia ciconia|Ciconiidae|omnivore|long|grassland,wetland|PAL>AFR
Common Crane|Grue cendrée|Grus grus|Gruidae|omnivore|long|wetland,grassland|PAL>AFR
Eurasian Coot|Foulque macroule|Fulica atra|Rallidae|plants|partial|wetland|PAL,IND,AUS
Common Moorhen|Gallinule poule-d'eau|Gallinula chloropus|Rallidae|omnivore|partial|wetland|PAL,AFR,IND
Great Crested Grebe|Grèbe huppé|Podiceps cristatus|Podicipedidae|fish|partial|wetland|PAL,AFR,AUS
Great Cormorant|Grand Cormoran|Phalacrocorax carbo|Phalacrocoracidae|fish|partial|coast,wetland|PAL,NEA,AFR,IND,AUS
Northern Lapwing|Vanneau huppé|Vanellus vanellus|Charadriidae|invertebrates|partial|grassland,wetland|PAL
Eurasian Oystercatcher|Huîtrier pie|Haematopus ostralegus|Haematopodidae|invertebrates|partial|coast|PAL
Pied Avocet|Avocette élégante|Recurvirostra avosetta|Recurvirostridae|invertebrates|partial|coast,wetland|PAL
Common Redshank|Chevalier gambette|Tringa totanus|Scolopacidae|invertebrates|partial|coast,wetland|PAL
Ruddy Turnstone|Tournepierre à collier|Arenaria interpres|Scolopacidae|invertebrates|long|coast,polar|POL>PAL
Black-headed Gull|Mouette rieuse|Chroicocephalus ridibundus|Laridae|omnivore|partial|coast,wetland,urban|PAL
European Herring Gull|Goéland argenté|Larus argentatus|Laridae|omnivore|partial|coast,urban|PAL
Common Tern|Sterne pierregarin|Sterna hirundo|Laridae|fish|long|coast,wetland|PAL>AFR,NEA>NEO
Arctic Tern|Sterne arctique|Sterna paradisaea|Laridae|fish|long|polar,ocean|POL>SEA
Atlantic Puffin|Macareux moine|Fratercula arctica|Alcidae|fish|pelagic|ocean,coast|PAL>SEA,NEA>SEA
Common Murre|Guillemot de Troïl|Uria aalge|Alcidae|fish|pelagic|ocean,coast|PAL>SEA,NEA>SEA
Razorbill|Petit Pingouin|Alca torda|Alcidae|fish|pelagic|ocean,coast|PAL>SEA,NEA>SEA
Northern Gannet|Fou de Bassan|Morus bassanus|Sulidae|fish|pelagic|ocean,coast|PAL>SEA,NEA>SEA
Northern Fulmar|Fulmar boréal|Fulmarus glacialis|Procellariidae|omnivore|pelagic|ocean|PAL>SEA,NEA>SEA
Manx Shearwater|Puffin des Anglais|Puffinus puffinus|Procellariidae|fish|long|ocean|PAL>NEO
Great Skua|Grand Labbe|Stercorarius skua|Stercorariidae|omnivore|pelagic|ocean,coast|PAL>SEA
American Robin|Merle d'Amérique|Turdus migratorius|Turdidae|omnivore|partial|forest,urban|NEA
Northern Cardinal|Cardinal rouge|Cardinalis cardinalis|Cardinalidae|seeds|resident|forest,urban|NEA
Blue Jay|Geai bleu|Cyanocitta cristata|Corvidae|omnivore|partial|forest,urban|NEA
Black-capped Chickadee|Mésange à tête noire|Poecile atricapillus|Paridae|omnivore|resident|forest|NEA
American Goldfinch|Chardonneret jaune|Spinus tristis|Fringillidae|seeds|partial|grassland|NEA
Dark-eyed Junco|Junco ardoisé|Junco hyemalis|Passerellidae|seeds|partial|forest|NEA
Song Sparrow|Bruant chanteur|Melospiza melodia|Passerellidae|omnivore|partial|wetland,grassland|NEA
Red-winged Blackbird|Carouge à épaulettes|Agelaius phoeniceus|Icteridae|omnivore|partial|wetland|NEA
Eastern Bluebird|Merlebleu de l'Est|Sialia sialis|Turdidae|insects|partial|grassland|NEA
Baltimore Oriole|Oriole de Baltimore|Icterus galbula|Icteridae|omnivore|long|forest|NEA>NEO
Scarlet Tanager|Piranga écarlate|Piranga olivacea|Cardinalidae|insects|long|forest|NEA>NEO
Indigo Bunting|Passerin indigo|Passerina cyanea|Cardinalidae|seeds|long|grassland|NEA>NEO
Ruby-throated Hummingbird|Colibri à gorge rubis|Archilochus colubris|Trochilidae|nectar|long|forest,urban|NEA>NEO
Anna's Hummingbird|Colibri d'Anna|Calypte anna|Trochilidae|nectar|resident|urban,forest|NEA
Belted Kingfisher|Martin-pêcheur d'Amérique|Megaceryle alcyon|Alcedinidae|fish|partial|wetland|NEA
Pileated Woodpecker|Grand Pic|Dryocopus pileatus|Picidae|insects|resident|forest|NEA
Northern Flicker|Pic flamboyant|Colaptes auratus|Picidae|insects|partial|forest,grassland|NEA
Great Horned Owl|Grand-duc d'Amérique|Bubo virginianus|Strigidae|meat|resident|forest,desert|NEA,NEO
Barred Owl|Chouette rayée|Strix varia|Strigidae|meat|resident|forest|NEA
Red-tailed Hawk|Buse à queue rousse|Buteo jamaicensis|Accipitridae|meat|partial|grassland,forest|NEA,NEO
American Kestrel|Crécerelle d'Amérique|Falco sparverius|Falconidae|meat|partial|grassland,urban|NEA,NEO
Turkey Vulture|Urubu à tête rouge|Cathartes aura|Cathartidae|carrion|partial|grassland,desert|NEA,NEO
Andean Condor|Condor des Andes|Vultur gryphus|Cathartidae|carrion|resident|mountain|NEO
Wild Turkey|Dindon sauvage|Meleagris gallopavo|Phasianidae|omnivore|resident|forest|NEA
Canada Goose|Bernache du Canada|Branta canadensis|Anatidae|plants|partial|wetland,grassland|NEA
Wood Duck|Canard branchu|Aix sponsa|Anatidae|omnivore|partial|wetland,forest|NEA
Common Loon|Plongeon huard|Gavia immer|Gaviidae|fish|partial|wetland|NEA
Great Blue Heron|Grand Héron|Ardea herodias|Ardeidae|fish|partial|wetland|NEA,NEO
Sandhill Crane|Grue du Canada|Antigone canadensis|Gruidae|omnivore|partial|wetland,grassland|NEA
Brown Pelican|Pélican brun|Pelecanus occidentalis|Pelecanidae|fish|partial|coast|NEA,NEO
American White Pelican|Pélican d'Amérique|Pelecanus erythrorhynchos|Pelecanidae|fish|partial|wetland|NEA
Roseate Spoonbill|Spatule rosée|Platalea ajaja|Threskiornithidae|invertebrates|resident|wetland,coast|NEA,NEO
Greater Roadrunner|Grand Géocoucou|Geococcyx californianus|Cuculidae|omnivore|resident|desert|NEA
Cactus Wren|Troglodyte des cactus|Campylorhynchus brunneicapillus|Troglodytidae|insects|resident|desert|NEA
California Quail|Colin de Californie|Callipepla californica|Odontophoridae|seeds|resident|grassland,desert|NEA
Steller's Jay|Geai de Steller|Cyanocitta stelleri|Corvidae|omnivore|resident|forest,mountain|NEA
Clark's Nutcracker|Cassenoix d'Amérique|Nucifraga columbiana|Corvidae|seeds|resident|mountain,forest|NEA
American Crow|Corneille d'Amérique|Corvus brachyrhynchos|Corvidae|omnivore|partial|urban,grassland|NEA
Northern Mockingbird|Moqueur polyglotte|Mimus polyglottos|Mimidae|omnivore|resident|urban,grassland|NEA,NEO
Black-billed Magpie|Pie d'Amérique|Pica hudsonia|Corvidae|omnivore|resident|grassland|NEA
Purple Martin|Hirondelle noire|Progne subis|Hirundinidae|insects|long|grassland,urban|NEA>NEO
Cedar Waxwing|Jaseur d'Amérique|Bombycilla cedrorum|Bombycillidae|fruit|nomadic|forest|NEA
Tufted Titmouse|Mésange bicolore|Baeolophus bicolor|Paridae|omnivore|resident|forest|NEA
White-breasted Nuthatch|Sittelle à poitrine blanche|Sitta carolinensis|Sittidae|omnivore|resident|forest|NEA
Scarlet Macaw|Ara rouge|Ara macao|Psittacidae|fruit|resident|tropical|NEO
Hyacinth Macaw|Ara hyacinthe|Anodorhynchus hyacinthinus|Psittacidae|seeds|resident|tropical,grassland|NEO
Resplendent Quetzal|Quetzal resplendissant|Pharomachrus mocinno|Trogonidae|fruit|partial|tropical,mountain|NEO
Keel-billed Toucan|Toucan à carène|Ramphastos sulfuratus|Ramphastidae|fruit|resident|tropical|NEO
Toco Toucan|Toucan toco|Ramphastos toco|Ramphastidae|fruit|resident|tropical,grassland|NEO
Harpy Eagle|Harpie féroce|Harpia harpyja|Accipitridae|meat|resident|tropical|NEO
Hoatzin|Hoazin huppé|Opisthocomus hoazin|Opisthocomidae|plants|resident|tropical,wetland|NEO
Greater Rhea|Nandou d'Amérique|Rhea americana|Rheidae|omnivore|resident|grassland|NEO
Andean Cock-of-the-rock|Coq-de-roche péruvien|Rupicola peruvianus|Cotingidae|fruit|resident|tropical,mountain|NEO
Blue-and-yellow Macaw|Ara bleu|Ara ararauna|Psittacidae|fruit|resident|tropical|NEO
Magnificent Frigatebird|Frégate superbe|Fregata magnificens|Fregatidae|fish|partial|ocean,coast|NEO,NEA
Blue-footed Booby|Fou à pieds bleus|Sula nebouxii|Sulidae|fish|resident|coast,ocean|NEO
Magellanic Penguin|Manchot de Magellan|Spheniscus magellanicus|Spheniscidae|fish|partial|coast,ocean|NEO
Sword-billed Hummingbird|Colibri porte-épée|Ensifera ensifera|Trochilidae|nectar|resident|mountain,tropical|NEO
Rufous Hornero|Fournier roux|Furnarius rufus|Furnariidae|insects|resident|grassland,urban|NEO
Great Kiskadee|Tyran quiquivi|Pitangus sulphuratus|Tyrannidae|omnivore|resident|urban,wetland|NEA,NEO
Scarlet Ibis|Ibis rouge|Eudocimus ruber|Threskiornithidae|invertebrates|resident|wetland,coast|NEO
Jabiru|Jabiru d'Amérique|Jabiru mycteria|Ciconiidae|fish|partial|wetland|NEO,NEA
Southern Lapwing|Vanneau téro|Vanellus chilensis|Charadriidae|invertebrates|resident|grassland|NEO
Rufous-collared Sparrow|Bruant chingolo|Zonotrichia capensis|Passerellidae|seeds|resident|mountain,urban|NEO
African Grey Parrot|Perroquet jaco|Psittacus erithacus|Psittacidae|fruit|resident|tropical|AFR
Secretarybird|Messager sagittaire|Sagittarius serpentarius|Sagittariidae|meat|resident|grassland|AFR
Common Ostrich|Autruche d'Afrique|Struthio camelus|Struthionidae|plants|resident|grassland,desert|AFR
Greater Flamingo|Flamant rose|Phoenicopterus roseus|Phoenicopteridae|invertebrates|partial|wetland,coast|AFR,PAL,IND
Shoebill|Bec-en-sabot du Nil|Balaeniceps rex|Balaenicipitidae|fish|resident|wetland|AFR
African Fish Eagle|Pygargue vocifer|Haliaeetus vocifer|Accipitridae|fish|resident|wetland|AFR
Lilac-breasted Roller|Rollier à longs brins|Coracias caudatus|Coraciidae|insects|partial|grassland|AFR
Southern Ground Hornbill|Bucorve du Sud|Bucorvus leadbeateri|Bucorvidae|omnivore|resident|grassland|AFR
Superb Starling|Choucador superbe|Lamprotornis superbus|Sturnidae|omnivore|resident|grassland|AFR
Red-billed Quelea|Travailleur à bec rouge|Quelea quelea|Ploceidae|seeds|nomadic|grassland|AFR
Helmeted Guineafowl|Pintade de Numidie|Numida meleagris|Numididae|omnivore|resident|grassland|AFR
Grey Crowned Crane|Grue royale|Balearica regulorum|Gruidae|omnivore|partial|wetland,grassland|AFR
Marabou Stork|Marabout d'Afrique|Leptoptilos crumenifer|Ciconiidae|carrion|partial|grassland,wetland|AFR
Cape Sugarbird|Protée du Cap|Promerops cafer|Promeropidae|nectar|resident|mountain|AFR
African Penguin|Manchot du Cap|Spheniscus demersus|Spheniscidae|fish|resident|coast|AFR
Hamerkop|Ombrette africaine|Scopus umbretta|Scopidae|omnivore|resident|wetland|AFR
Pied Crow|Corbeau pie|Corvus albus|Corvidae|omnivore|resident|urban,grassland|AFR
Malachite Kingfisher|Martin-pêcheur huppé|Corythornis cristatus|Alcedinidae|fish|resident|wetland|AFR
Sociable Weaver|Républicain social|Philetairus socius|Ploceidae|omnivore|resident|desert|AFR
Common Fiscal|Pie-grièche fiscale|Lanius collaris|Laniidae|insects|resident|grassland|AFR
Indian Peafowl|Paon bleu|Pavo cristatus|Phasianidae|omnivore|resident|forest,grassland|IND
Red Junglefowl|Coq bankiva|Gallus gallus|Phasianidae|omnivore|resident|forest,tropical|IND
Great Hornbill|Calao bicorne|Buceros bicornis|Bucerotidae|fruit|resident|tropical|IND
Oriental Magpie-Robin|Dayal|Copsychus saularis|Muscicapidae|insects|resident|urban,forest|IND
Rose-ringed Parakeet|Perruche à collier|Psittacula krameri|Psittacidae|fruit|resident|urban,forest|IND,AFR
Common Myna|Martin triste|Acridotheres tristis|Sturnidae|omnivore|resident|urban|IND
Asian Koel|Coucou koël|Eudynamys scolopaceus|Cuculidae|fruit|resident|urban,forest|IND
Red-crowned Crane|Grue du Japon|Grus japonensis|Gruidae|omnivore|partial|wetland|PAL
Mandarin Duck|Canard mandarin|Aix galericulata|Anatidae|omnivore|partial|wetland,forest|PAL
Himalayan Monal|Lophophore resplendissant|Lophophorus impejanus|Phasianidae|omnivore|resident|mountain|IND
Emu|Émeu d'Australie|Dromaius novaehollandiae|Casuariidae|omnivore|nomadic|grassland,desert|AUS
Southern Cassowary|Casoar à casque|Casuarius casuarius|Casuariidae|fruit|resident|tropical|AUS
Laughing Kookaburra|Martin-chasseur géant|Dacelo novaeguineae|Alcedinidae|meat|resident|forest|AUS
Rainbow Lorikeet|Loriquet arc-en-ciel|Trichoglossus moluccanus|Psittacidae|nectar|partial|forest,urban|AUS
Galah|Cacatoès rosalbin|Eolophus roseicapilla|Cacatuidae|seeds|nomadic|grassland,urban|AUS
Budgerigar|Perruche ondulée|Melopsittacus undulatus|Psittaculidae|seeds|nomadic|desert,grassland|AUS
Sulphur-crested Cockatoo|Cacatoès à huppe jaune|Cacatua galerita|Cacatuidae|seeds|resident|forest,urban|AUS
Superb Lyrebird|Ménure superbe|Menura novaehollandiae|Menuridae|insects|resident|forest|AUS
Kea|Nestor kéa|Nestor notabilis|Strigopidae|omnivore|resident|mountain|AUS
Brown Kiwi|Kiwi brun|Apteryx mantelli|Apterygidae|invertebrates|resident|forest|AUS
Kākāpō|Kakapo|Strigops habroptilus|Strigopidae|plants|resident|forest|AUS
Australian Magpie|Gymnorhine flûteur|Gymnorhina tibicen|Artamidae|omnivore|resident|urban,grassland|AUS
Splendid Fairywren|Mérion splendide|Malurus splendens|Maluridae|insects|resident|desert,grassland|AUS
Emperor Penguin|Manchot empereur|Aptenodytes forsteri|Spheniscidae|fish|resident|polar,ocean|POL
Adélie Penguin|Manchot Adélie|Pygoscelis adeliae|Spheniscidae|invertebrates|partial|polar,ocean|POL
Little Penguin|Manchot pygmée|Eudyptula minor|Spheniscidae|fish|resident|coast|AUS
Wandering Albatross|Albatros hurleur|Diomedea exulans|Diomedeidae|fish|pelagic|ocean|SEA
Black-browed Albatross|Albatros à sourcils noirs|Thalassarche melanophris|Diomedeidae|fish|pelagic|ocean|SEA
Wilson's Storm Petrel|Océanite de Wilson|Oceanites oceanicus|Oceanitidae|invertebrates|long|ocean|POL>SEA
South Polar Skua|Labbe de McCormick|Stercorarius maccormicki|Stercorariidae|omnivore|long|polar,ocean|POL>SEA
Snow Petrel|Pétrel des neiges|Pagodroma nivea|Procellariidae|fish|resident|polar,ocean|POL
Red-tailed Tropicbird|Phaéton à brins rouges|Phaethon rubricauda|Phaethontidae|fish|pelagic|ocean|SEA
Great Frigatebird|Frégate du Pacifique|Fregata minor|Fregatidae|fish|pelagic|ocean|SEA
Wedge-tailed Shearwater|Puffin du Pacifique|Ardenna pacifica|Procellariidae|fish|pelagic|ocean|SEA
Bar-tailed Godwit|Barge rousse|Limosa lapponica|Scolopacidae|invertebrates|long|coast|POL>AUS
`

export const species: readonly SpeciesRecord[] = rows
  .trim()
  .split('\n')
  .map((row) => parse(row.trim()))