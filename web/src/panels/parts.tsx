import type { ReactNode } from "react";
import { Anchor } from "@mantine/core";
import type { Level, Signal } from "../core/model";
import { LEVEL_NAME } from "../core/model";
import { ago } from "../core/format";
import { useStore } from "../core/store";
import { isNew } from "../core/useWorld";
import { Glyph } from "../map/shapes";

export const Section = ({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) => (
  <section className="section">
    <header>
      <h3>{title}</h3>
      {aside}
    </header>
    {children}
  </section>
);
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="fact">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
export const LevelTag = ({ level }: { level: Level }) => <span className={`level l${level}`}>{LEVEL_NAME[level]}</span>;
export const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noreferrer" size="xs">
    {children}
  </Anchor>
);

export function SignalRow({ s, aside }: { s: Signal; aside?: string }) {
  const { select, selected } = useStore();
  return (
    <button className={`row${selected === s.id ? " on" : ""}`} onClick={() => select(s.id)}>
      <Glyph layer={s.layer} level={s.level} />
      <span className="row-main">
        <span className="row-title">{s.title}</span>
        <span className="row-sub">
          {isNew(s) && <i className="new">New</i>}
          {aside ?? ago(s.time)}
          {(s.layer !== "shipping" || !s.level) && s.detail && `, ${s.detail}`}
        </span>
      </span>
      <span className={`metric l${s.level}`}>{s.metric}</span>
    </button>
  );
}
