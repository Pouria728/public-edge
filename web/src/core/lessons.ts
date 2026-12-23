/** Lessons great investors gave away for free, in our own words, each with its original. */
import type { useStore } from "./store";

type Place = Partial<Pick<ReturnType<typeof useStore.getState>, "supply" | "money" | "people" | "panel">>;
export type Lesson = { id: string; who: string; title: string; text: string; source: string; url: string; use?: { label: string; go: Place } };

const LETTERS = "https://www.berkshirehathaway.com/letters";
export const LESSONS: Lesson[] = [
  { id: "market", who: "Warren Buffett", title: "The price is an offer, not an order",
    text: "Think of the market as a moody partner who names a new price every day. You may use the price when it is silly and ignore it the rest of the time. What the business earns does not change with the partner's mood.",
    source: "Letter to shareholders, 1987", url: `${LETTERS}/1987.html` },
  { id: "circle", who: "Warren Buffett", title: "Know where your knowledge ends",
    text: "You do not need to understand every company, only the ones you buy. A small circle of things you really know is enough, as long as you are honest about its edge.",
    source: "Letter to shareholders, 1996", url: `${LETTERS}/1996.html`, use: { label: "Test it on an idea", go: { panel: "ideas" } } },
  { id: "margin", who: "Warren Buffett", title: "Leave room to be wrong",
    text: "If your estimate of what a company is worth is only a little above its price, walk away. A wide gap protects you when the estimate turns out to be too kind.",
    source: "Letter to shareholders, 1992", url: `${LETTERS}/1992.html` },
  { id: "fear", who: "Warren Buffett", title: "Be careful when everyone is sure",
    text: "Waves of fear and greed will always come, and nobody knows when. He does not try to time them. He only tries to lean the other way: careful in a crowd of buyers, interested in a crowd of sellers.",
    source: "Letter to shareholders, 1986", url: `${LETTERS}/1986.html`, use: { label: "See where the crowd is", go: { money: "bets" } } },
  { id: "index", who: "Warren Buffett", title: "Most people do not need to pick shares",
    text: "For people who do not invest for a living he suggests a very cheap fund that follows the 500 largest US companies. It is also what he planned for his wife: 90% in such a fund, 10% in short-term government bonds.",
    source: "Letter to shareholders, 2013 (PDF)", url: `${LETTERS}/2013ltr.pdf` },
  { id: "incentive", who: "Charlie Munger", title: "First ask what someone gains",
    text: "Rewards drive behaviour more than even clever people expect. Before you trust advice, a report or a manager, look at how that person is paid and what they put in themselves.",
    source: "The Psychology of Human Misjudgment", url: "https://fs.blog/great-talks/psychology-human-misjudgment/", use: { label: "See bosses who paid with their own money", go: { people: "insiders" } } },
  { id: "cycle", who: "Howard Marks", title: "You cannot predict, but you can prepare",
    text: "The economy, lending and markets move in cycles. No one knows the date of the next turn, but you can judge roughly where we stand and avoid behaving as if a trend will last for ever.",
    source: "Oaktree memo, 2001", url: "https://www.oaktreecapital.com/insights/memo/you-cant-predict-you-can-prepare", use: { label: "See interest rates", go: { money: "rates" } } },
  { id: "machine", who: "Ray Dalio", title: "One person's spending is another's income",
    text: "Credit lets people spend more than they earn, which lifts everyone's income until the debt has to be paid back. Watching how fast loans grow tells you which part of that story we are in.",
    source: "How the Economic Machine Works (30 min video)", url: "https://www.youtube.com/watch?v=PHe0bXAIuk0", use: { label: "See loans and savings", go: { money: "cash" } } },
  { id: "value", who: "Aswath Damodaran", title: "Every price tells a story about the future",
    text: "A company is worth the cash it will bring in, given how fast it grows and how risky it is. Turn the story you believe into those three numbers, then see whether the price still makes sense. His whole university course is free.",
    source: "NYU Stern, free course pages", url: "https://pages.stern.nyu.edu/~adamodar/" },
  { id: "news", who: "Our own test", title: "By the time you read it, the price has moved",
    text: "We tested thousands of insider purchases over 20 years. Prices jumped on the day of the news, but someone who bought the next day did no better than a coin flip a year later. A signal is a reason to study, not to hurry.",
    source: "Public Edge study", url: "https://github.com/Pouria728/public-edge#do-these-alerts-matter-tested-on-20-years" },
];
/** The lesson that fits what is open. */
export const LESSON_FOR: Record<string, string> = { insider: "incentive", bet: "fear", stock: "margin", country: "machine", passage: "cycle", port: "cycle", fund: "news", news: "market" };
