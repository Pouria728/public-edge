select month from (
    select month, lag(cast(month || '-01' as date)) over (order by month) as before
    from {{ source('raw', 'months') }}
) where date_diff('month', before, cast(month || '-01' as date)) <> 1
