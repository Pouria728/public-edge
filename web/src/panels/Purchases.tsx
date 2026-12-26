import { useMemo, useState } from "react";
import { Button, Checkbox, Select, TextInput } from "@mantine/core";
import "mantine-datatable/styles.css";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { save, toCsv } from "../core/cite";
import { INDUSTRY } from "../core/drivers";
import { filterId, pick, readFilter, reportUrl, usePurchases, type Buy, type Filter } from "../core/buys";
import { day, money, shortDay } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Out } from "./parts";

const PAGE = 50;
export default function PurchaseTable({ filter }: { filter: string }) {
  const { refine, select } = useStore();
  const { asOf } = usePicture();
  const q = usePurchases();
  const f = readFilter(filter);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<DataTableSortStatus<Buy>>({ columnAccessor: "filed", direction: "desc" });
  const change = (x: Partial<Filter>) => { setPage(1); refine(filterId({ ...f, ...x })); };
  const rows = useMemo(() => {
    const k = sort.columnAccessor as keyof Buy, way = sort.direction === "asc" ? 1 : -1;
    const order = (a: Buy, b: Buy) => (typeof a[k] === "number" ? (a[k] as number) - (b[k] as number) : String(a[k] ?? "").localeCompare(String(b[k] ?? "")));
    return pick(q.data?.rows ?? [], readFilter(filter), asOf).sort((a, b) => way * order(a, b) || b.value - a.value);
  }, [q.data, filter, asOf, sort]);
  // Only industries that somebody bought in.
  const industries = useMemo(() => [...new Set((q.data?.rows ?? []).map((b) => b.industry))].flatMap((v) => (v && INDUSTRY[v] ? [{ value: v, label: INDUSTRY[v][0].toUpperCase() + INDUSTRY[v].slice(1) }] : [])).sort((a, b) => a.label.localeCompare(b.label)), [q.data]);
  if (q.isError) return <p className="empty">The list of purchases could not be loaded. <button className="link" onClick={() => void q.refetch()}>Try again</button></p>;
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <>
      <header className="subject">
        <p>Insider buying</p>
        <h2>Every purchase by directors and executives</h2>
        <p className="sub">{q.data ? `Reports since ${day(q.data.since)}, to ${day(q.data.through)}. Plans fixed in advance, funds and purchases under $10k are left out.` : "Loading"}</p>
      </header>
      <div className="filters">
        <TextInput size="xs" label="Company or person" placeholder="OXY, INTC" value={f.find} onChange={(e) => change({ find: e.currentTarget.value })} />
        <Select size="xs" label="Industry" placeholder="All" clearable value={f.industry || null} onChange={(v) => change({ industry: v ?? "" })} searchable data={industries} />
        <Select size="xs" label="At least" allowDeselect={false} value={f.min} onChange={(v) => change({ min: v! })} data={[["10000", "$10k"], ["100000", "$100k"], ["1000000", "$1M"], ["10000000", "$10M"]].map(([value, label]) => ({ value, label }))} />
        <Select size="xs" label="Reported in" allowDeselect={false} value={f.days} onChange={(v) => change({ days: v! })} data={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "A year"]].map(([value, label]) => ({ value, label }))} />
        <Checkbox size="xs" label="Only alerts" checked={!!f.unusual} onChange={(e) => change({ unusual: e.currentTarget.checked ? "1" : "" })} />
      </div>
      <div className="table-sum">
        <span>{rows.length.toLocaleString("en-US")} purchases, {money(total)} together</span>
        <Button size="compact-xs" variant="default" disabled={!rows.length} onClick={() => save(`insider-purchases-${asOf}.csv`, toCsv(rows.map((r) => ({ ...r, report: reportUrl(r) }))))}>Download CSV</Button>
      </div>
      <DataTable<Buy>
        className="buys" minHeight={180} fetching={q.isPending} idAccessor="accession" withTableBorder={false} highlightOnHover verticalSpacing={5} horizontalSpacing={8} fz={12}
        records={rows.slice((page - 1) * PAGE, page * PAGE)} totalRecords={rows.length} recordsPerPage={PAGE} page={page} onPageChange={setPage} paginationSize="xs" paginationActiveTextColor="dark.9"
        sortStatus={sort} onSortStatusChange={(s) => { setSort(s); setPage(1); }} noRecordsText="No purchase fits these filters" getPaginationControlProps={(c) => ({ "aria-label": `${c} page` })}
        columns={[
          { accessor: "filed", title: "Reported", sortable: true, width: 92, render: (b) => <Out href={reportUrl(b)}>{shortDay(b.filed)}</Out> },
          { accessor: "company", title: "Company", sortable: true, render: (b) => <button className="cell" onClick={() => select(`stock:${b.ticker}`)}>{b.company} <small>{b.ticker}</small></button> },
          { accessor: "person", title: "Who", sortable: true, render: (b) => <>{b.person}<small className="under">{b.role}</small></> },
          { accessor: "industry", title: "Industry", sortable: true, render: (b) => (b.industry ? INDUSTRY[b.industry] : "") },
          { accessor: "value", title: "Value", sortable: true, textAlign: "right", render: (b) => <span className={`num l${b.unusual}`}>{money(b.value)}</span> },
          { accessor: "price", title: "Price", sortable: true, textAlign: "right", render: (b) => <span className="num">${b.price.toLocaleString("en-US")}</span> },
        ]}
      />
      <p className="hint">The date opens the SEC report. Coloured amounts are part of an alert. Large sums are not always a free choice: some directors buy for a fund they manage, or in a new share issue. Industries are named only where our other sources measure something about them.</p>
    </>
  );
}
