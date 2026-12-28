-- Every company with a trade in the feed. The industry division follows the SEC's SIC ranges.
select
    c.company_id,
    c.ticker,
    coalesce(c.company_name, t.any_name) as company_name,
    c.city,
    c.state,
    c.first_filed_on,
    coalesce(c.industry_code, t.any_code) as industry_code,
    case
        when coalesce(c.industry_code, t.any_code) is null then 'Unknown'
        when coalesce(c.industry_code, t.any_code) < 1000 then 'Farming and fishing'
        when coalesce(c.industry_code, t.any_code) < 1500 then 'Mining, oil and gas'
        when coalesce(c.industry_code, t.any_code) < 1800 then 'Construction'
        when coalesce(c.industry_code, t.any_code) < 4000 then 'Manufacturing'
        when coalesce(c.industry_code, t.any_code) < 5000 then 'Transport, power and telecoms'
        when coalesce(c.industry_code, t.any_code) < 5200 then 'Wholesale'
        when coalesce(c.industry_code, t.any_code) < 6000 then 'Shops and restaurants'
        when coalesce(c.industry_code, t.any_code) < 6800 then 'Finance and property'
        when coalesce(c.industry_code, t.any_code) < 9000 then 'Services'
        else 'Other'
    end as division
from {{ ref('clean_companies') }} as c
inner join (
    select cast(cik as bigint) as company_id, max(company) as any_name, max(try_cast(sic as integer)) as any_code
    from {{ source('raw', 'buys') }}
    group by 1
    union
    select distinct s.company_id, null, null
    from {{ ref('clean_trades') }} as s
    where s.side = 'sell' and s.company_id not in (select cast(cik as bigint) from {{ source('raw', 'buys') }})
) as t on t.company_id = c.company_id
