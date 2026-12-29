-- Every unusual purchase the website shows: one row per alert, with the reason in a few words.
with alerts as (
    select unnest(alerts) as a
    from read_json('{{ var("site") }}/feed.json', maximum_object_size = 100000000)
)

select
    a.id as alert_id,
    cast(split_part(a.id, '-', 1) as bigint) as company_id,
    cast(a.date as date) as alert_on,
    a.company as company_name,
    case
        when list_contains(a.rules, 'record') then 'Largest ever'
        when list_contains(a.rules, 'group') then '3 or more people'
        when list_contains(a.rules, 'comeback') then 'First in 3 years'
        else 'CEO or CFO'
    end as why_unusual,
    cast(len(list_distinct([p.name for p in a.purchases])) as integer) as people,
    cast(a.total as double) as total_usd
from alerts
