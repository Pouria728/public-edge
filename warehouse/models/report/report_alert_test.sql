-- The 20-year test of unusual purchases: what share did better than 10 similar stocks, by rule and time after the news.
with rows as (
    select unnest("table") as r
    from read_json('../reports/alert_evidence.json', maximum_object_size = 50000000)
)

select
    case r.rule when 'all' then 'All alerts' when 'comeback' then 'First in 3 years' when 'group' then '3 or more people' when 'record' then 'Largest ever' when 'top_exec' then 'CEO or CFO' else r.rule end as rule_name,
    case r."window" when 'reaction' then 'News day' when '1w' then '1 week' when '1m' then '1 month' when '3m' then '3 months' when '6m' then '6 months' when '12m' then '1 year' end as time_after,
    case r."window" when 'reaction' then 1 when '1w' then 2 when '1m' then 3 when '3m' then 4 when '6m' then 5 when '12m' then 6 end as time_order,
    case r.period when 'all' then 'All years' when 'early' then '2007-2018' when 'late' then '2019-2026' end as years,
    cast(r.n as integer) as alerts_tested,
    cast(r.beat as double) as share_better,
    cast(r.lo as double) as share_low,
    cast(r.hi as double) as share_high,
    cast(r.median as double) as typical_extra,
    case r."window" when 'reaction' then 'Before you can buy' else 'After you buy' end as when_measured
from rows
