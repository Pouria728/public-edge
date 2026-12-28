-- One row per company, with real types and one spelling for "no ticker".
select
    cast(c.cik as bigint) as company_id,
    case when upper(trim(c.ticker)) in ('', 'NONE', 'N/A', 'NA') then null else upper(trim(c.ticker)) end as ticker,
    nullif(trim(c.company), '') as company_name,
    try_cast(c.sic as integer) as industry_code,
    cast(c.first_filed as date) as first_filed_on,
    p.city,
    p.state
from {{ source('raw', 'companies') }} as c
left join {{ source('raw', 'places') }} as p on p.cik = c.cik
