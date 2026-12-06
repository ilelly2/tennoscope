/**
 * How to get whole families of items the catalog gives no source for: every Kuva weapon comes the
 * same way, as does every Tenet and every Coda weapon. Checked against the Warframe wiki on
 * 2026-12-06; the wiki link on each guide stays the place for the details.
 */
export interface FamilyGuide {
  title: string
  /** One line, for the hover card. */
  summary: string
  steps: string[]
}

const VALENCE = 'Valence Fusion merges two copies of the same weapon into one with a stronger bonus element, up to 60%. Mods, Forma and Catalysts on the copy you give up are lost.'

const kuva: FamilyGuide = {
  title: 'Kuva weapons',
  summary: 'Vanquish a Kuva Lich carrying it.',
  steps: [
    'Finish The War Within and reach Mastery Rank 5. Confronting a Lich in Saturn Proxima also needs a Railjack.',
    'In a level 20+ Grineer mission (not Sorties, Fissures, Invasions or quests), a Kuva Larvling appears after the lights flicker yellow. It shows the weapon its Lich will carry; let it go to try for another.',
    'Mercy-kill the Larvling with your Parazon to create the Lich.',
    'Find your Lich\'s three Requiem Mods, from Requiem Relics cracked in Kuva Siphons and Kuva Floods, and learn their order by stabbing the Lich in confrontations.',
    'Vanquish the Lich: the weapon goes to your Foundry and ignores its Mastery Rank requirement. Converting the Lich makes it an ally instead, without the weapon.',
    'Each Kuva weapon carries a 25–60% bonus element, set by the Warframe you created the Lich with. ' + VALENCE,
  ],
}

const tenet: FamilyGuide = {
  title: 'Tenet weapons',
  summary: 'Vanquish a Sister of Parvos carrying it, or buy it from Ergo Glast.',
  steps: [
    'Finish The War Within and Call of the Tempestarii, and reach Mastery Rank 5.',
    'In a level 10+ Corpus ship mission, a Sister Candidate can appear. It shows the ranged weapon its Sister will carry; let it go to try for another.',
    'Mercy-kill the Candidate with your Parazon to create the Sister, find her Requiem Mods in the right order, and Vanquish her. The weapon goes to your Foundry and ignores its Mastery Rank requirement.',
    'Tenet melee weapons and the Tenet Ferrox come from Ergo Glast in any Relay instead, for 40 Corrupted Holokeys each. Each offer\'s bonus element changes every 4 days.',
    VALENCE,
  ],
}

const coda: FamilyGuide = {
  title: 'Coda weapons',
  summary: 'Buy it from Eleanor with Live Heartcells, from vanquishing a Technocyte Coda.',
  steps: [
    'Finish The Hex quest.',
    'In Höllvania, Techrot enemies in Exterminate, Hell-Scrub and Legacyte Harvest missions (and their bounties) can drop a Mixtape. Hacking it creates a Technocyte Coda.',
    'Vanquish the Coda to earn Live Heartcells.',
    'Trade 10 Live Heartcells to Eleanor for a Coda weapon. Her offers alternate between two batches, and each offer\'s bonus element changes every 4 days. You need a free weapon slot.',
    VALENCE,
  ],
}

const prisma: FamilyGuide = {
  title: 'Prisma items',
  summary: 'Sold by Baro Ki\'Teer for credits and Ducats during his Relay visits.',
  steps: [
    'Baro Ki\'Teer, the Void Trader, visits a Relay for a few days at a time with a changing stock.',
    'Prisma items cost credits plus Ducats, for example 50,000 credits and 600 Ducats.',
    'Ducats come from trading Prime parts at a Relay\'s Ducat kiosks.',
    'Not every Prisma item comes back every visit, so check his stock each time.',
  ],
}

const event: FamilyGuide = {
  title: 'Wraith and Vandal weapons',
  summary: 'Event rewards. Some return through Baro Ki\'Teer.',
  steps: [
    'Most first came from limited-time events, Invasions, Tactical Alerts or Elite Sanctuary Onslaught.',
    'Baro Ki\'Teer brings some back for credits and Ducats, among them several Wraiths and the Prova, Quanta, Opticor, Supra and Glaxion Vandals.',
    'The rest come back only when their event or reward does. The wiki lists each one\'s history.',
  ],
}

const dex: FamilyGuide = {
  title: 'Dex weapons',
  summary: 'Anniversary gifts, each March.',
  steps: [
    'During Warframe\'s anniversary each March, logging in gives that year\'s Dex gift.',
    'Special "Gifts of the Lotus" alerts during the anniversary give earlier years\' Dex items.',
  ],
}

const founders: FamilyGuide = {
  title: 'Founders items',
  summary: 'Founders Program exclusive; no longer obtainable.',
  steps: ['Excalibur Prime, Skana Prime and Lato Prime were given to Founders who supported Warframe before its release. They cannot be obtained any more.'],
}

const kubrow: FamilyGuide = {
  title: 'Kubrows',
  summary: 'Hatch a Kubrow Egg in your Orbiter\'s Incubator.',
  steps: [
    'Finish Howl of the Kubrow for the Incubator Power Core.',
    'Kubrow Eggs drop from Kubrow Dens on Earth\'s Grineer forest tiles, or cost 10 platinum in the Market.',
    'Incubation takes 48 hours, 24 with the Incubator Upgrade Segment. The breed is random unless you use a Genetic Code Template.',
  ],
}

const kavat: FamilyGuide = {
  title: 'Kavats',
  summary: 'Breed one in the Incubator from Kavat Genetic Codes.',
  steps: [
    'Install the Kavat Incubator Upgrade Segment, from Dojo Tenno Lab research or the Market.',
    'Scan Feral Kavats for Kavat Genetic Codes. Each breeding takes 10 codes and an Incubator Power Core.',
    'Adarza and Smeeta Kavats come from breeding. The breed is random unless you use a Genetic Code Template.',
  ],
}

const infested: FamilyGuide = {
  title: 'Predasites and Vulpaphylas',
  summary: 'Revive one with Son in the Necralisk on Deimos.',
  steps: [
    'Capture a weakened subspecies through Conservation in the Cambion Drift.',
    'Buy a Mutagen and an Antigen blueprint from Son in the Necralisk with Entrati standing, and build them.',
    'Revivify the companion with Son for 5,000 credits.',
  ],
}

const charger: FamilyGuide = {
  title: 'Helminth Charger',
  summary: 'Drain a matured Helminth Cyst at the Incubator.',
  steps: ['Let your Helminth Cyst mature, then choose to drain it at the Incubator: that guarantees a Helminth Charger, and the cyst grows back.'],
}

const mk1: FamilyGuide = {
  title: 'Mk1 weapons',
  summary: 'Starter weapons, sold built in the Market for credits.',
  steps: ['Buy it built from the in-game Market for credits. Most players start with one.'],
}

/** The family an item belongs to, by its name, or `null` for one the catalog covers alone. */
export function familyGuide(name: string): FamilyGuide | null {
  if (/^Kuva /.test(name)) return kuva
  if (/^Tenet /.test(name)) return tenet
  if (/^(Dual )?Coda /.test(name)) return coda
  if (/^Prisma /.test(name)) return prisma
  if (/ (Wraith|Vandal)$/.test(name)) return event
  if (/^Dex /.test(name)) return dex
  if (['Excalibur Prime', 'Skana Prime', 'Lato Prime'].includes(name)) return founders
  if (/ Kubrow$/.test(name)) return kubrow
  if (/ Kavat$/.test(name)) return kavat
  if (/ (Predasite|Vulpaphyla)$/.test(name)) return infested
  if (name === 'Helminth Charger') return charger
  if (/^Mk1-/.test(name)) return mk1
  return null
}
