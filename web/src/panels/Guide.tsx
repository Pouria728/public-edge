import { has } from "../core/off";
import { useMemo, useRef } from "react";
import { useKeepScroll } from "../core/keep";
import { filterId } from "../core/buys";
import { betIdeas, companyIdeas, supplyIdeas, type Idea } from "../core/ideas";
import { LESSONS, type Lesson } from "../core/lessons";
import { addDays, shortDay } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import type { LayerId } from "../core/model";
import { Glyph } from "../map/shapes";
import { Out } from "./parts";

function IdeaGroup({ title, ask, layer, ideas }: { title: string; ask: string[]; layer: LayerId; ideas: Idea[] }) {
  const { select } = useStore();
  if (!ideas.length) return null;
  return (
    <section className="ideas">
      <h3>{title}</h3>
      {ideas.map((i) => (
        <button key={i.id} data-id={i.id} className="row" onClick={() => select(i.id)}>
          <Glyph layer={layer} level={i.score >= 2 ? 2 : 1} />
          <span className="row-main">
            <span className="row-title"><b>{i.title}</b></span>
            {i.why.map((w) => <span key={w} className="why">{w}</span>)}
          </span>
          <small>{shortDay(i.date)}</small>
        </button>
      ))}
      <div className="ask">
        <b>Ask yourself</b>
        <ul>{ask.map((q) => <li key={q}>{q}</li>)}</ul>
      </div>
    </section>
  );
}

export function Ideas() {
  const { q, bets, states, asOf } = usePicture();
  const { select } = useStore();
  const box = useRef<HTMLDivElement>(null);
  useKeepScroll(box, "ideas");
  const feed = q.insider.data;
  // Only what was public on the chosen day.
  const companies = useMemo(() => companyIdeas((feed?.alerts ?? []).filter((a) => a.date <= asOf && a.date > addDays(asOf, -180)), (feed?.investors ?? []).filter((f) => f.filed <= asOf)), [feed, asOf]);
  const crowded = useMemo(() => betIdeas(bets), [bets]);
  const supply = useMemo(() => supplyIdeas(states), [states]);
  return (
    <div className="scroll" ref={box}>
      <p className="intro">Where several signs meet. A place to start your own research, not advice to buy. In our 20-year test, buying after an insider alert was a coin flip.</p>
      <IdeaGroup title="Companies" layer="insider" ideas={companies}
        ask={["Can I explain in two sentences how it earns money?", "Does it make cash, and how much does it owe? Open it and read the books.", "Why is it cheap, and what if that reason is right?"]} />
      <p className="hint pad"><button className="link" onClick={() => select(filterId({}))}>Search all insider purchases</button> by size, industry or company.</p>
      <IdeaGroup title="Crowded bets" layer="money" ideas={crowded}
        ask={["What does everyone here believe?", "What news would force them all to change sides at once?"]} />
      {has("ships") && <IdeaGroup title="Supply lines" layer="shipping" ideas={supply}
        ask={["Is it only weather or a holiday?", "Who needs what passes here, and who sells the same from elsewhere?", "Has the price of those goods moved yet?"]} />}
      {!companies.length && !crowded.length && !supply.length && <p className="empty">Reading the sources</p>}
    </div>
  );
}

export function LessonCard({ l }: { l: Lesson }) {
  const { go } = useStore();
  return (
    <article className="lesson">
      <p className="who">{l.who}</p>
      <h3>{l.title}</h3>
      <p>{l.text}</p>
      <footer>
        <Out href={l.url}>{l.source}</Out>
        {l.use && <button className="link" onClick={() => go(l.use!.go)}>{l.use.label}</button>}
      </footer>
    </article>
  );
}
export function Lessons() {
  const box = useRef<HTMLDivElement>(null);
  useKeepScroll(box, "lessons");
  return <div className="scroll" ref={box}>
    <p className="intro">What great investors gave away for free, in our words. The link opens the original.</p>
    {LESSONS.map((l) => <LessonCard key={l.id} l={l} />)}
  </div>;
}
