import { useMemo } from "react";
import { CopyButton } from "@mantine/core";
import { brief } from "../core/brief";
import type { Chain } from "../core/chain";
import { day } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Section } from "./parts";

export function Brief() {
  const { q, states, bets, passages, signals, asOf } = usePicture();
  const { select, back, set } = useStore();
  const feed = q.insider.data;
  // Insider, rate and economy figures only exist for today, so an earlier date leaves them out.
  const lines = useMemo(() => brief(back ? undefined : feed, states, bets, signals), [feed, states, bets, signals, back]);
  const figures = useMemo(
    () => passages.reduce((n, p) => n + p.days.length * 3, 0) + (q.bets.data ?? []).reduce((n, m) => n + m.weeks.length * 3, 0) + (feed ? feed.yields.length * 4 + feed.economy.reduce((n, g) => n + g.history.length, 0) + feed.alerts.length : 0) + signals.length + (q.ports.data?.length ?? 0),
    [passages, q.bets.data, q.ports.data, feed, signals],
  );
  const market = bets.find((b) => b.market.code === "13874A");
  if (!lines.length) return <p className="empty">Reading the sources</p>;
  return (
    <section className="brief">
      <p className="what">What professionals follow and most people never see: ships, funds&apos; bets, bosses buying their own shares. Each is compared with its own past, and only the unusual turns <em>orange</em>. Facts, not advice. <button className="link" onClick={() => set({ about: true })}>How it works</button></p>
      <header>
        <h2>{back ? day(asOf) : "Today"} in one minute</h2>
        <CopyButton value={`Public Edge, ${day(asOf)}\n${lines.map((l) => `${l.topic}: ${l.text}`).join("\n")}`}>
          {({ copied, copy }) => <button className="link" onClick={copy}>{copied ? "Copied" : "Copy"}</button>}
        </CopyButton>
      </header>
      {lines.map((l) => (l.id ? (
        <button key={l.topic} data-id={l.id} onClick={() => select(l.id)}><b>{l.topic}</b><span>{l.text}</span></button>
      ) : <div key={l.topic}><b>{l.topic}</b><span>{l.text}</span></div>))}
      {market && <p className="calm"><b>Own a broad fund, not single shares?</b> Unusual does not mean dangerous: a few things here are orange in most weeks by chance alone. Funds&apos; bet on the S&amp;P 500 is {market.level ? "unusual now" : "normal"}. <button className="link" onClick={() => select("bet:13874A")}>See it</button></p>}
      <p className="hint">Read for you: {figures.toLocaleString("en-US")} figures from {Object.values(q).filter((x) => x.data).length} sources.</p>
    </section>
  );
}

export function ChainView({ chain }: { chain: Chain }) {
  const { select } = useStore();
  return (
    <Section title="Follow the chain">
      <ol className="chain">
        {chain.steps.map((s) => (
          <li key={s.ask} className={s.sign ? "yes" : ""}>
            <b>{s.ask}</b>
            <p>{s.answer} {[...(s.go ? [s.go] : []), ...(s.more ?? [])].map((g) => <button key={g.id} className="link" onClick={() => select(g.id)}>{g.label}</button>)}</p>
          </li>
        ))}
      </ol>
      <p className="read"><b>Read together.</b> {chain.read}</p>
    </Section>
  );
}
