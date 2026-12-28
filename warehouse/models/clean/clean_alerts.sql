-- What the website shows: one row per purchase inside a published alert.
with alerts as (
    select unnest(alerts) as a
    from read_json('{{ var("site") }}/feed.json', maximum_object_size = 100000000)
),

purchases as (select a.id as alert_id, a.ticker, cast(a.date as date) as alert_on, unnest(a.purchases) as p from alerts)

select
    alert_id,
    ticker,
    alert_on,
    regexp_extract(p.url, '([0-9]{10}-[0-9]{2}-[0-9]{6})', 1) as accession,
    p.name as person_name,
    cast(p.bought as date) as traded_on,
    cast(p.value as double) as value_usd
from purchases
