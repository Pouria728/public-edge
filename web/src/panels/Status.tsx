import { ago, day } from "../core/format";
import { RUNS, streak, useNights, useProblems } from "../core/nights";
import { USED } from "../core/sources";
import { usePicture } from "../core/useWorld";
import { lateOnes, SourceList, useNewest } from "./LayerRail";
import { Out, Section } from "./parts";

const WORD = { ok: "worked", failed: "failed", running: "running now" };

/** Is everything working? The nights come from GitHub's own record, the sources from this very browser. */
export default function Status() {
  const { q } = usePicture();
  const nights = useNights(), problems = useProblems();
  const down = USED.filter((id) => q[id].isError).length, late = lateOnes(useNewest()).length, wait = USED.filter((id) => q[id].isPending).length;
  const list = nights.data ?? [], good = list.find((n) => n.state === "ok"), row = streak(list);
  const through = q.insider.data?.data_through;
  return (
    <div className="status">
      <header className="subject">
        <h2>Is everything working?</h2>
        <p className="sub" role="status">
          {wait ? `Still reading ${wait} of ${USED.length} sources.` : down || late ? `${down ? `${down} of ${USED.length} sources ${down === 1 ? "does" : "do"} not answer` : ""}${down && late ? ", " : ""}${late ? `${late} late` : ""}.` : `All ${USED.length} sources answer, and none is late.`}
          {problems.data && (problems.data.length ? ` ${problems.data.length} known ${problems.data.length === 1 ? "problem" : "problems"}.` : " No known problems.")}
        </p>
      </header>
      <Section title="The nightly update" aside={<Out href={RUNS}>Every run on GitHub</Out>}>
        {nights.isError ? <p className="empty">GitHub did not tell us how the last nights went. <button className="link" onClick={() => void nights.refetch()}>Try again</button></p>
          : nights.isPending ? <p className="empty">Asking GitHub</p> : (
            <>
              <p>{good ? <>Last worked <b>{ago(good.ended)}</b>.</> : "None of the last nights worked."} {row > 1 ? `${row === list.length ? "All" : "The last"} ${row} nights went well.` : row === 0 && list.length ? "The newest one failed, so the page shows older data." : ""}{through && ` Insider purchases to ${day(through)}.`}</p>
              <ul className="nights">{list.slice(0, 14).map((n) => <li key={n.id}><a href={n.url} target="_blank" rel="noreferrer"><i className={`dot ${n.state === "ok" ? "ok" : n.state === "failed" ? "bad" : "wait"}`} />{day(n.began)}<b>{WORD[n.state]}</b></a></li>)}</ul>
              <p className="hint">It runs from Tuesday to Saturday, after the US market has closed. A night that fails is tried again the next night, and nothing is lost.</p>
            </>
          )}
      </Section>
      <Section title="Known problems">
        {problems.isError ? <p className="empty">GitHub did not send the list of problems.</p> : problems.isPending ? <p className="empty">Asking GitHub</p>
          : problems.data.length ? <ul className="nights">{problems.data.map((p) => <li key={p.id}><a href={p.url} target="_blank" rel="noreferrer"><i className="dot bad" />{p.title}<b>since {day(p.since)}</b></a></li>)}</ul>
          : <p>None. A program looks every day, and opens a public report when a run fails or data comes late.</p>}
      </Section>
      <Section title="The sources, seen from your browser"><SourceList /></Section>
    </div>
  );
}
