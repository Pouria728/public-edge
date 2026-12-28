-- A calendar without gaps, which Power BI needs for its date functions.
select
    cast(d as date) as day,
    year(d) as year,
    quarter(d) as quarter,
    month(d) as month,
    strftime(d, '%Y-%m') as year_month,
    dayname(d) as weekday
from range(
    (select cast(date_trunc('year', min(traded_on)) as timestamp) from {{ ref('fact_trades') }}),
    (select cast(max(filed_on) + 1 as timestamp) from {{ ref('fact_trades') }}),
    interval 1 day
) as r(d)
