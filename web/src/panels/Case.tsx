import type { Alert } from "../types";
import { useCase, weigh, type Holder, type Line } from "../core/case";
import { percent } from "../core/format";
import { sameName } from "../core/ideas";
import { deals } from "../core/quarter";
import { usePicture } from "../core/useWorld";
import { stake } from "./Company";
import { Section } from "./parts";

const Lines = ({ title, tone, lines }: { title: string; tone: string; lines: Line[] }) => (
  <div className={`side ${tone}`}>
    <h4>{title}</h4>
    {lines.length ? <ul>{lines.map((l) => <li key={l.text}>{l.text}{l.note && <small>{l.note}</small>}</li>)}</ul> : <p className="empty">Nothing we found</p>}
  </div>
);

/** Before following somebody: the facts for and against, side by side. */
export function TheCase({ alert }: { alert: Alert }) {
  const { q, asOf } = usePicture();
  const found = useCase(alert.id);
  if (found.isPending) return <Section title="Before you follow them"><p className="empty">Loading</p></Section>;
  if (!found.data) return <Section title="Before you follow them"><p className="empty">{found.isError ? "The facts could not be loaded." : "Not worked out yet for this purchase. The next nightly update adds it."}</p></Section>;
  const name = sameName(alert.company);
  const holders = (q.insider.data?.investors ?? []).filter((f) => f.filed <= asOf).flatMap((f): Holder[] => {
    const s = stake(f, name);
    return s ? [{ name: f.name, move: s.move, kind: deals(f).get(name)?.kind, period: f.period }] : [];
  });
  const t = q.insider.data?.evidence.case;
  const w = weigh(alert, found.data, holders, asOf);
  return (
    <div className="case">
      <Section title="Before you follow them" aside={<span>Facts, not a verdict</span>}>
        {w.next && <p className="read">{w.next.text}</p>}
        <div className="sides">
          <Lines title="Speaks for it" tone="good" lines={w.good} />
          <Lines title="Speaks against it" tone="bad" lines={w.bad} />
          <Lines title="Not known" tone="open" lines={w.open} />
        </div>
        {w.neither.length > 0 && <p className="hint">Says little either way: {w.neither.map((l) => l.text).join(". ")}.</p>}
        {t && (
          <p className="hint">We tested these facts on {t.all.n.toLocaleString("en-US")} alerts since 2006. Counting them did not pick winners: with most on its side, a purchase still did better than similar shares only about half the time. Two warnings held a little: buying out of habit ({percent(t.habit.beat)} did better a year later, only {t.habit.n} cases) and adding under 5% to what one owned ({percent(t.small.beat)}, {t.small.n} cases).</p>
        )}
        <p className="hint">Prices here come from the insiders' own reports.</p>
      </Section>
    </div>
  );
}
