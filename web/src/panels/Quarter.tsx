import { useMemo, useState } from "react";
import { SegmentedControl, TextInput } from "@mantine/core";
import { DataTable } from "mantine-datatable";
import { day, money } from "../core/format";
import { dealWords, quarter, type Deal, type Share } from "../core/quarter";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { useTickerOf } from "./Company";

const PAGE = 25;
const ORDER = {
  money: (a: Share, b: Share) => b.size - a.size,
  sold: (a: Share, b: Share) => b.sold.length - b.bought.length - (a.sold.length - a.bought.length) || b.size - a.size,
  bought: (a: Share, b: Share) => b.bought.length - b.sold.length - (a.bought.length - a.sold.length) || b.size - a.size,
};
/** The narrow panel names the three largest; the workspace has room for all. */
function Deals({ list }: { list: Deal[] }) {
  const { wide, set } = useStore();
  return (
    <>
      {list.slice(0, wide ? undefined : 3).map((d) => <span key={d.id} className="deal">{d.investor}<small>{dealWords(d)}, {money(Math.abs(d.usd))}</small></span>)}
      {!wide && list.length > 3 && <button className="link deal" onClick={() => set({ wide: true })}>and {list.length - 3} more</button>}
    </>
  );
}

/** Eleven separate SEC reports as one table: which shares did the large investors agree on? */
export default function Quarter() {
  const { q, asOf } = usePicture();
  const { select } = useStore();
  const [by, setBy] = useState<keyof typeof ORDER>("money");
  const [find, setFind] = useState("");
  const [page, setPage] = useState(1);
  const tickerOf = useTickerOf();
  const funds = useMemo(() => (q.insider.data?.investors ?? []).filter((f) => f.filed <= asOf), [q.insider.data, asOf]);
  const rows = useMemo(() => {
    const word = find.trim().toLowerCase();
    return quarter(funds).filter((s) => !word || s.name.toLowerCase().includes(word) || tickerOf(s.name)?.toLowerCase() === word).sort(ORDER[by]);
  }, [funds, by, find, tickerOf]);
  return (
    <>
      <header className="subject">
        <p>Big investors</p>
        <h2>What they did with the same shares</h2>
        <p className="sub">{funds.length ? `${funds.length} portfolios, the quarter to ${day(funds[0].period)}` : q.insider.isPending ? "Loading" : `No portfolio reports on file for ${day(asOf)}.`}</p>
      </header>
      <div className="filters quarter">
        <SegmentedControl size="xs" aria-label="Order" value={by} onChange={(v) => { setBy(v as keyof typeof ORDER); setPage(1); }} data={[{ value: "money", label: "Most money" }, { value: "bought", label: "Most buyers" }, { value: "sold", label: "Most sellers" }]} />
        <TextInput size="xs" aria-label="Find a share" placeholder="Find a share" value={find} onChange={(e) => { setFind(e.currentTarget.value); setPage(1); }} />
      </div>
      <DataTable<Share>
        className="buys" minHeight={180} idAccessor="key" withTableBorder={false} verticalSpacing={5} horizontalSpacing={8} fz={12} verticalAlign="top"
        records={rows.slice((page - 1) * PAGE, page * PAGE)} totalRecords={rows.length} recordsPerPage={PAGE} page={page} onPageChange={setPage} paginationSize="xs" paginationActiveTextColor="dark.9"
        noRecordsText="No share by that name was bought or sold" getPaginationControlProps={(c) => ({ "aria-label": `${c} page` })}
        columns={[
          { accessor: "name", title: "Share", render: (s) => { const t = tickerOf(s.name); return t ? <button className="cell" onClick={() => select(`stock:${t}`)}>{s.name} <small>{t}</small></button> : s.name; } },
          { accessor: "bought", title: "Bought", render: (s) => <Deals list={s.bought} /> },
          { accessor: "sold", title: "Sold", render: (s) => <Deals list={s.sold} /> },
          { accessor: "net", title: "Together", textAlign: "right", render: (s) => <span className="num">{s.net < 0 ? "sold" : "bought"} {money(Math.abs(s.net))}</span> },
        ]}
      />
      <p className="hint">From the 150 largest holdings of each investor and what each sold. Dollars are the shares moved at the price on the last day of the quarter, not what was paid. These reports come out up to 45 days late, and Renaissance and Bridgewater trade thousands of shares by computer, so one more name on a list says little.</p>
    </>
  );
}
