import { passageHeat, type Heat } from "./heat";
/** What outside the company moves its business, and how that looks today. */
import type { Feed, Gauge } from "../types";
import type { BetState, PassageState } from "./model";
import { count, fewer, signed } from "./format";
import { side } from "./words";

type Rule = { industry: string; bets?: string[]; passages?: string[]; gauges?: string[]; rates?: boolean; look?: ["trials" | "devices", string]; why: string };
/** Where to look when what moves a company is not something we measure. */
const LOOK = {
  trials: (name: string) => `https://clinicaltrials.gov/search?spons=${encodeURIComponent(name)}`,
  devices: () => "https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfPMN/pmn.cfm",
};
export const lookAt = (name: string, look?: Rule["look"]) => look && { href: LOOK[look[0]](name), label: look[1] };
const RULES: Record<string, Rule> = {
  oil: { industry: "oil", bets: ["067651"], passages: ["Strait of Hormuz"], why: "It sells oil or works for those who do, so the oil price sets the mood." },
  gas: { industry: "natural gas", bets: ["023651"], why: "It moves or sells natural gas." },
  coal: { industry: "coal", bets: ["023651"], why: "Power plants burn more coal when gas is dear, and less when it is cheap." },
  gold: { industry: "gold mining", bets: ["088691", "084691"], why: "Its income follows the gold price while its costs do not." },
  metals: { industry: "metals", bets: ["085692"], gauges: ["INDPRO"], why: "It sells metals, which factories buy." },
  food: { industry: "food and farming", bets: ["001602", "002602", "005602"], why: "Crops are its raw material or its product." },
  drinks: { industry: "drinks and tobacco", gauges: ["RSAFS"], why: "People buy these in good and bad times, so taxes, rules and changing habits matter more than the economy." },
  fertiliser: { industry: "farm chemicals", bets: ["023651", "002602"], why: "Gas is its main raw material, and farmers buy more when corn is dear." },
  chemicals: { industry: "chemicals and plastics", bets: ["067651", "023651"], gauges: ["INDPRO"], why: "Oil and gas are its raw materials, and factories are its customers." },
  paper: { industry: "paper and packaging", gauges: ["INDPRO", "RSAFS"], why: "Boxes follow the goods that are made and sold." },
  ships: { industry: "shipping", passages: ["Suez Canal", "Panama Canal"], bets: ["067651"], why: "Longer routes keep more ships busy, and fuel is a large cost." },
  airlines: { industry: "airlines", bets: ["067651"], gauges: ["RSAFS"], why: "Fuel is one of its largest costs." },
  freight: { industry: "freight on land", bets: ["067651"], gauges: ["INDPRO", "RSAFS"], why: "It carries what is made and sold, and fuel is a large cost." },
  travel: { industry: "travel and leisure", gauges: ["RSAFS", "ICSA"], why: "Trips and tickets are among the first things people cut when money is short." },
  restaurants: { industry: "restaurants", gauges: ["RSAFS", "ICSA"], why: "People eat out more when they have work and money to spare." },
  chips: { industry: "computer chips", passages: ["Taiwan Strait"], gauges: ["DGORDER"], why: "Much of the world's chip making is in Taiwan." },
  electronics: { industry: "computers and electronics", gauges: ["DGORDER"], why: "Companies order equipment when they feel safe to invest, and put it off when they do not." },
  machines: { industry: "machines and tools", gauges: ["DGORDER", "INDPRO"], why: "Factories buy machines when they are busy." },
  aircraft: { industry: "aircraft and defence", gauges: ["DGORDER"], why: "Airlines and governments order years ahead. Large contracts are named in its own reports." },
  cars: { industry: "cars", gauges: ["TOTALSA"], bets: ["085692"], rates: true, why: "Most cars are bought on credit." },
  builders: { industry: "home building", gauges: ["HOUST"], rates: true, why: "Mortgages follow long interest rates." },
  materials: { industry: "building materials", gauges: ["HOUST"], rates: true, why: "It sells more when more is built." },
  household: { industry: "furniture and appliances", gauges: ["HOUST", "RSAFS"], why: "People furnish when they move into a new home." },
  consumer: { industry: "clothes and personal goods", gauges: ["RSAFS", "ICSA"], why: "It lives from what households spend." },
  shops: { industry: "retail", gauges: ["RSAFS", "ICSA"], why: "It lives from what households spend." },
  banks: { industry: "banking", gauges: ["BUSLOANS", "DPSACBW027SBOG"], rates: true, why: "It earns the gap between what it pays savers and charges borrowers." },
  lenders: { industry: "lending", gauges: ["ICSA"], rates: true, why: "It borrows money to lend it on, and loses when people without work stop paying." },
  insurers: { industry: "insurance", rates: true, why: "It invests the premiums, mostly in bonds, until claims are paid. Large disasters cost it money." },
  investing: { industry: "brokers and asset managers", bets: ["13874A", "1170E1"], why: "Its fees grow when share prices rise and people trade." },
  property: { industry: "property", rates: true, why: "It buys buildings with borrowed money and is held for its rent, so interest matters twice." },
  power: { industry: "electric power", rates: true, bets: ["023651"], why: "It builds plants and lines with borrowed money, and often burns gas. Regulators set many of its prices." },
  water: { industry: "water supply", rates: true, why: "It builds pipes with borrowed money, and regulators set its prices." },
  waste: { industry: "waste and cleaning up", gauges: ["INDPRO"], why: "Contracts make its income steady. Factories and building sites add to it when they are busy." },
  drugs: { industry: "medicines and biotech", look: ["trials", "Its trials at ClinicalTrials.gov"], why: "Trial results and approvals decide its future. Those without a product yet also depend on fresh money from investors." },
  devices: { industry: "medical devices", look: ["devices", "Its approvals at the US drug agency (FDA)"], why: "Approvals, and what insurers agree to pay for, matter more than the economy." },
  care: { industry: "health care", why: "What the state and insurers pay for treatment matters more than the economy." },
  software: { industry: "software and data", why: "Customers mostly pay by the month or year, so new customers, and those who leave, decide. Its quarterly reports count them." },
  telecom: { industry: "telephone and internet", why: "Subscribers and the cost of building networks decide. Its quarterly reports show both." },
  media: { industry: "media and advertising", gauges: ["RSAFS"], why: "Companies advertise more when people spend more." },
  staffing: { industry: "temporary work", gauges: ["ICSA"], why: "Companies let temporary staff go first, and hire them first when business returns." },
  education: { industry: "education", why: "The number of students, and the rules for state student loans, decide." },
  minerals: { industry: "other minerals", why: "It digs up one thing, such as lithium, uranium or sand, and lives from the price of that. We do not follow those prices." },
  construction: { industry: "construction and engineering", gauges: ["BUSLOANS"], rates: true, why: "Large projects are paid with loans, and are ordered years ahead." },
  wholesale: { industry: "wholesale", gauges: ["ISRATIO", "INDPRO"], why: "It buys in bulk and sells on. Customers with full stores order less." },
  services: { industry: "services to companies", why: "This code covers very different firms, from payments to ride apps to consultants. Its annual report says who pays it." },
  finance: { industry: "other finance", why: "This code covers very different firms, from card companies to crypto. Its annual report says how it earns." },
  shells: { industry: "blank-check companies", rates: true, why: "It has no business yet: it holds cash and looks for a company to buy. The deal it finds decides everything." },
  funds: { industry: "investment funds", rates: true, bets: ["13874A"], why: "It is not a business but a basket of loans or shares. What it holds, and its fees, decide." },
};

/** The other way round: which industries feel it when a passage changes. */
export const exposed = (passage: string) => Object.entries(RULES).flatMap(([group, r]) => (r.passages?.includes(passage) ? [{ group, industry: r.industry, why: r.why }] : []));
export const INDUSTRY = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.industry]));

export type Driver = { id: string | null; name: string; text: string; value: string; level: Heat };
export function drivers(group: string | undefined, bets: BetState[], states: PassageState[], economy: Gauge[], yields: Feed["yields"]) {
  const rule = group ? RULES[group] : undefined;
  if (!rule) return null;
  const list: Driver[] = [
    ...(rule.bets ?? []).flatMap((c) => bets.filter((b) => b.market.code === c)).map((b) => ({ id: `bet:${b.market.code}`, name: `Funds' bet on ${b.market.name}`, text: `Usually ${side(b.usual)}`, value: side(b.now.net), level: b.level })),
    ...(rule.passages ?? []).flatMap((n) => states.filter((s) => s.passage.name === n)).map((s) => ({ id: `passage:${s.passage.id}`, name: s.passage.name, text: `${count(s.now)} ships a day, ${s.lasting ? `in ${s.lasting.from} to ${s.lasting.to} it was` : "usually"} ${count(s.usual)}`, value: fewer(s.change), level: passageHeat(s) })),
    ...(rule.gauges ?? []).flatMap((id) => economy.filter((g) => g.id === id)).map((g) => ({ id: null, name: g.name, text: `Against a year ago. Typical is ${signed(g.usual)}`, value: signed(g.change), level: g.level })),
  ];
  const now = yields.at(-1), month = yields.at(-22);
  if (rule.rates && now && month) {
    const move = now[3] - month[3];
    list.push({ id: null, name: "US 10-year interest", text: `${Math.abs(move).toFixed(2)} points ${move < 0 ? "lower" : "higher"} than a month ago`, value: `${now[3].toFixed(2)}%`, level: 0 });
  }
  // Not measured at all is an answer; measured but not here yet, or missing, is another.
  const measured = !!(rule.bets || rule.passages || rule.gauges || rule.rates);
  return { ...rule, list, measured };
}
