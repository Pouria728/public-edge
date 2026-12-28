-- Twenty years of mood: how many insiders bought against how many sold, beside the average of the year before.
select
    month,
    cast(buyers as integer) as buyers,
    cast(sellers as integer) as sellers,
    cast(buyers as double) / nullif(cast(sellers as double), 0) as buyers_per_seller,
    avg(cast(buyers as double) / nullif(cast(sellers as double), 0)) over (order by month rows between 12 preceding and 1 preceding) as usual_year_before
from {{ source('raw', 'months') }}
