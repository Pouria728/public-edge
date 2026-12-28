select trade_key from {{ ref('clean_trades') }} where traded_on > filed_on or filed_on > current_date
