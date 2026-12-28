-- Every purchase shown on the website must be in the filings, with the same date and value (to the dollar).
select a.*
from {{ ref('clean_alerts') }} as a
left join {{ ref('clean_trades') }} as t
    on t.accession = a.accession and t.side = 'buy' and t.traded_on = a.traded_on and abs(t.value_usd - a.value_usd) <= 1
where t.accession is null
