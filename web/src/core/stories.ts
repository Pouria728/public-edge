/** What each passage is for, and why it is disturbed. Written by hand from the named reports: update `checked` when read again. */
export type Source = { name: string; url: string };
export type Event = { date: string; text: string; from: Source };
export type Story = {
  /** What it joins, in one line. */
  joins: string;
  /** What passes, from where to where. Only with a report that says so. */
  cargo?: { text: string; from: Source[] };
  weight?: { text: string; from: Source };
  /** Why it is out of the ordinary, oldest first. `start` is the day prices are measured from. */
  why?: { start: string; checked: string; short: string; events: Event[]; other: { text: string; from: Source[] } };
  /** Goods whose price it could move, each with a good to compare with. */
  goods?: { id: string; against: string }[];
};

const EIA = { name: "US Energy Information Administration", url: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints" };
const TIMES = { name: "The Moscow Times", url: "https://www.themoscowtimes.com/2026/07/20/ukrainian-strikes-slash-russian-grain-exports-analysts-say-a93293" };
const AZOV = { name: "UkrAgroConsult", url: "https://ukragroconsult.com/en/news/resumption-of-russian-grain-shipping-in-the-azov-sea-may-be-temporary/" };
const KPLER = { name: "Kpler", url: "https://www.kpler.com/blog/russian-wheat-exports-constrained-following-ukrainian-attacks" };
const FERRY = { name: "Around Prague", url: "https://aroundprague.cz/en/news/world/free-ferries-to-crimea-begin-as-kerch-bridge-repairs-drag-on-no-date-given" };
const JAZEERA = { name: "Al Jazeera", url: "https://www.aljazeera.com/news/2026/12/5/how-are-ships-getting-through-bab-al-mandeb-despite-houthi-threat" };
const NATIONAL = { name: "The National", url: "https://www.thenationalnews.com/news/mena/2026/12/15/red-sea-shipping-grows-but-remains-below-pre-2023-houthi-attack-levels/" };
const IRAN = { name: "Wikipedia, 2026 Iran war fuel crisis", url: "https://en.wikipedia.org/wiki/2026_Iran_war_fuel_crisis" };
const BRIEF = { name: "Straits.live", url: "https://straits.live/briefs/2026-12-25" };
const INTENT = { name: "Intent", url: "https://intent.press/en/news/economy/2026/damage-to-the-kerch-bridge-has-blocked-the-ports-of-the-azov-sea/" };
const BOARD = { name: "Commodity Board", url: "https://commodity-board.com/russian-wheat-prices-jump-as-summit-and-kerch-disruption-reshape-black-sea-flows" };
const CHECKED = "2026-12-27";

const redSea: Event[] = [
  { date: "2023-11", text: "The Houthis in Yemen began to attack ships in the Red Sea, so many owners sent theirs around Africa.", from: JAZEERA },
  { date: "2026-07", text: "The Houthis said they would stop ships linked to Saudi Arabia.", from: JAZEERA },
  { date: "2026-11", text: "Traffic rose for a third month, to the most since December 2023, but it is still far below normal.", from: JAZEERA },
];

export const STORIES: Record<string, Story> = {
  "Kerch Strait": {
    joins: "The only way by sea between the Sea of Azov and the Black Sea.",
    cargo: { text: "Above all Russian wheat, and also sunflower oil, coal and fuels. The grain comes down the Don river and from ports such as Rostov, Azov and Taganrog. Small ships take it to Turkey, or to bigger ships that wait just outside the strait. Turkey is Russia's largest buyer of grain; Egypt is another big one.", from: [KPLER, TIMES, INTENT] },
    weight: { text: "About a third of the wheat that Russia sells by sea started here.", from: KPLER },
    goods: [{ id: "wheat", against: "corn" }, { id: "sunflower", against: "corn" }],
    why: { start: "2026-07-10", checked: CHECKED, short: "The war has closed it. It matters for Russian wheat, far less for the rest of the world's goods.", other: { text: "Russia now sends more grain through its Baltic ports. Wheat grown in other countries can also take its place, so buyers do not go without.", from: [BOARD, KPLER] },
      events: [
        { date: "2022-02", text: "Russia's war on Ukraine began. About 50 ships a day were counted here in 2021, and only 5 to 15 a day since 2023. Some may only have switched off their position signal.", from: { name: "IMF PortWatch", url: "https://portwatch.imf.org" } },
        { date: "2026-07-10", text: "Russia stopped letting ships through, after Ukrainian drones attacked ships in the Sea of Azov.", from: TIMES },
        { date: "2026-10-30", text: "A few grain ships got permits, valid only until 15 November.", from: AZOV },
        { date: "2026-11-17", text: "A strike brought down a road arch of the Kerch bridge. Ukraine's navy says it lies in the ship channel and big ships cannot pass. No date for clearing it is known.", from: FERRY },
      ] },
  },
  "Strait of Hormuz": {
    joins: "The only way by sea out of the Persian Gulf.",
    cargo: { text: "Oil from Saudi Arabia, Iraq, the Emirates, Kuwait and Iran, and liquefied gas from Qatar. Nine tenths of the crude goes to Asia, above all China, India, Japan and South Korea.", from: [EIA] },
    weight: { text: "Before the war it carried about a fifth of all the oil the world uses, and a fifth of its liquefied gas trade. Pipelines can replace only about a quarter of that oil.", from: EIA },
    goods: [{ id: "oil", against: "copper" }, { id: "gas_asia", against: "coal" }],
    why: { start: "2026-02-28", checked: CHECKED, short: "The war with Iran has nearly closed it. It matters for oil and gas everywhere, and most of all in Asia.", other: { text: "Saudi Arabia and the Emirates have pipelines that end outside the strait, for part of their oil. Gas from Qatar has no such way out.", from: [EIA] },
      events: [
        { date: "2026-02-28", text: "The United States and Israel struck Iran. Iran warned ships to stay away and then declared the strait closed.", from: IRAN },
        { date: "2026-12-25", text: "Still restricted. Tankers are still being attacked nearby, and Iran and the United States have not agreed on reopening it.", from: BRIEF },
      ] },
  },
  "Bab el-Mandeb Strait": {
    joins: "The southern door of the Red Sea, on the way from Asia to Europe through Suez.",
    cargo: { text: "Containers between Asia and Europe, Gulf oil going west, and Russian oil going to Asia.", from: [EIA, JAZEERA] },
    weight: { text: "Oil passing here fell from 9.3 million barrels a day in 2023 to 4.2 million in early 2025.", from: EIA },
    why: { start: "2023-11-19", checked: CHECKED, short: "Attacks in the Red Sea keep many ships away. Goods still arrive, but later and at a higher cost.", events: redSea, other: { text: "Ships go around the Cape of Good Hope instead, about 15 days longer for a tanker from the Gulf to Europe. The goods still arrive, so expect dearer and slower transport more than a shortage. We have no free price for that transport, so we cannot measure it here.", from: [EIA] } },
  },
  "Suez Canal": {
    joins: "The short way between Asia and Europe, from the Red Sea to the Mediterranean.",
    cargo: { text: "Containers between Asia and Europe, Gulf oil and fuels for Europe, and Russian oil for Asia.", from: [EIA, NATIONAL] },
    weight: { text: "Going around Africa instead takes a tanker about 15 days longer.", from: EIA },
    why: { start: "2023-11-19", checked: CHECKED, short: "Attacks in the Red Sea keep many ships away. Goods still arrive, but later and at a higher cost.", events: redSea, other: { text: "Ships go around the Cape of Good Hope instead, about 15 days longer for a tanker from the Gulf to Europe. The goods still arrive, so expect dearer and slower transport more than a shortage. We have no free price for that transport, so we cannot measure it here.", from: [EIA] } },
  },
  "Cape of Good Hope": {
    joins: "The long way between Asia and Europe, around the south of Africa.",
    cargo: { text: "Oil from the Americas and West Africa to Asia, and since 2023 many ships that used to take Suez.", from: [EIA, NATIONAL] },
    weight: { text: "About a tenth of the oil that moves by sea.", from: EIA },
    why: { start: "2023-11-19", checked: CHECKED, short: "Ships that avoid the Red Sea come this way instead.", events: redSea, other: { text: "More ships here is the other side of fewer in the Red Sea. The longer trip keeps more ships busy, which tends to make transport dearer.", from: [] } },
  },
  "Malacca Strait": { joins: "The short way between the Indian Ocean and East Asia.", cargo: { text: "Gulf oil for East Asia, nearly half of it for China.", from: [EIA] }, weight: { text: "The busiest strait for oil: 29% of all oil that moves by sea.", from: EIA }, goods: [{ id: "oil", against: "copper" }] },
  "Bosporus Strait": { joins: "The only way by sea out of the Black Sea.", cargo: { text: "Oil from Kazakhstan, Russia and Azerbaijan for Europe and Asia.", from: [EIA] }, weight: { text: "About 5% of the oil that moves by sea passes the Turkish straits.", from: EIA }, goods: [{ id: "wheat", against: "corn" }, { id: "oil", against: "copper" }] },
  "Panama Canal": { joins: "The short way between the Atlantic and the Pacific.", cargo: { text: "Fuels and cooking gas from the US Gulf coast to Asia and South America.", from: [EIA] }, weight: { text: "About 3% of the oil and fuels that move by sea.", from: EIA } },
  "Oresund Strait": { joins: "One of the ways between the Baltic Sea and the North Sea.", cargo: { text: "The Danish straits together carry Russian oil and fuels, much of it now for Asia.", from: [EIA] }, weight: { text: "All Danish straits together: about 6% of the oil that moves by sea.", from: EIA } },
  "Gibraltar Strait": { joins: "The door between the Atlantic and the Mediterranean." },
  "Dover Strait": { joins: "The narrow sea between England and France, on the way to Rotterdam, Antwerp and Hamburg." },
  "Taiwan Strait": { joins: "Between China and Taiwan, on the way from South China to North China, Korea and Japan." },
  "Korea Strait": { joins: "Between South Korea and Japan, past the port of Busan." },
  "Tsugaru Strait": { joins: "Through northern Japan, on the way from East Asia to North America." },
  "Luzon Strait": { joins: "Between Taiwan and the Philippines, from the South China Sea to the Pacific." },
  "Lombok Strait": { joins: "Next to Bali. Ships too big or too deep for Malacca take it, also from Australia to China." },
  "Ombai Strait": { joins: "Next to Timor, a deep way between the Indian Ocean and the seas of eastern Indonesia." },
  "Bohai Strait": { joins: "The door to the Chinese ports of Tianjin and Tangshan, near Beijing." },
  "Torres Strait": { joins: "Between Australia and New Guinea, on the way to Australia's east coast." },
  "Sunda Strait": { joins: "Between Java and Sumatra, from the Indian Ocean to the Java Sea." },
  "Makassar Strait": { joins: "Between Borneo and Sulawesi, on the way from Australia to China." },
  "Magellan Strait": { joins: "Through the southern tip of South America." },
  "Yucatan Channel": { joins: "Between Mexico and Cuba, out of the Gulf of Mexico." },
  "Windward Passage": { joins: "Between Cuba and Haiti, from the US east coast to the Panama Canal." },
  "Mona Passage": { joins: "Between the Dominican Republic and Puerto Rico, from the Atlantic to the Caribbean and the Panama Canal." },
  "Balabac Strait": { joins: "Between Borneo and Palawan, from the South China Sea to the Sulu Sea." },
  "Bering Strait": { joins: "Between Russia and Alaska, the way into the Arctic." },
  "Mindoro Strait": { joins: "Through the western Philippines, on the way from Australia to China." },
};

/** Goods ships carry, by kind of ship, in words. */
export const KINDS = { tanker: "tankers (oil, fuels, chemicals, cooking oil)", dry_bulk: "bulk ships (grain, coal, ore)", container: "container ships (finished goods)", general_cargo: "small cargo ships", roro: "car and truck ferries" } as const;
