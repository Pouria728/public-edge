-- Neither number may be missing, and a purchase must have cost something.
select trade_key from {{ ref('clean_trades') }}
where shares is null or value_usd is null or shares <= 0 or value_usd < 0 or (side = 'buy' and value_usd = 0)
