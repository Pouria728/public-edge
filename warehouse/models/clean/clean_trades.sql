-- Purchases and sales in one shape. A sale has a negative signed_value.
with both_sides as (
    select accession, filed, cik, owner_cik, owner, title, planned, trade_date, shares, value, owned_after, 'buy' as side
    from {{ source('raw', 'buys') }}
    union all
    select accession, filed, cik, owner_cik, owner, title, planned, trade_date, shares, value, null, 'sell'
    from {{ source('raw', 'sales') }}
),

typed as (
    select
        accession || '-' || owner_cik || '-' || trade_date || '-' || side as trade_key,
        accession,
        side,
        cast(cik as bigint) as company_id,
        cast(owner_cik as bigint) as person_id,
        nullif(trim(owner), '') as person_name,
        nullif(trim(title), '') as person_title,
        planned = '1' as is_planned,
        cast(trade_date as date) as traded_on,
        cast(filed as date) as filed_on,
        cast(shares as double) as shares,
        cast(value as double) as value_usd,
        try_cast(owned_after as double) as shares_after
    from both_sides
)

select
    *,
    value_usd / nullif(shares, 0) as price_usd,
    case when side = 'buy' then value_usd else -value_usd end as signed_value_usd,
    date_diff('day', traded_on, filed_on) as days_to_file
from typed
