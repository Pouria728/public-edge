-- One in a thousand is a slip in a filing. More would mean that we read the filings wrongly.
select count(*) as without_price from {{ ref('clean_trades') }} where value_usd = 0
having count(*) > (select count(*) / 1000 from {{ ref('clean_trades') }})
