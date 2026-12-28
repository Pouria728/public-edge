-- One row per person, company, day and side. Trades planned long before are kept, and marked.
-- A filing sometimes gives a price of zero. That is not a trade on the market, so it stays in the clean layer only.
select t.*
from {{ ref('clean_trades') }} as t
inner join {{ ref('clean_companies') }} as c on c.company_id = t.company_id
where t.value_usd > 0
