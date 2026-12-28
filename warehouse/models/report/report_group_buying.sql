-- Companies where three or more people bought within 14 days, as SQL window functions see it.
-- Close to the website's rule "group", but without its checks on offerings and typing errors.
with buys as (
    select company_id, person_id, filed_on, value_usd
    from {{ ref('fact_trades') }}
    where side = 'buy' and not is_planned and value_usd between 10000 and 500000000
),

windows as (
    select
        company_id,
        filed_on,
        count(distinct person_id) over w as people,
        sum(value_usd) over w as total_usd
    from buys
    window w as (partition by company_id order by filed_on range between interval 14 days preceding and current row)
),

best as (
    select *, row_number() over (partition by company_id order by people desc, total_usd desc, filed_on) as place
    from windows
    where people >= 3 and total_usd >= 500000
)

select b.company_id, c.ticker, c.company_name, b.filed_on as seen_on, b.people, round(b.total_usd) as total_usd
from best as b
inner join {{ ref('dim_company') }} as c on c.company_id = b.company_id
where b.place = 1
