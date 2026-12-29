-- The measured gap must lie inside its own interval, and agree with the shares in report_profit.
select s.gap_of_100
from {{ ref('report_test_size') }} as s
cross join (
    select 100 * sum(case when who_order = 1 then share else -share end) as gap
    from {{ ref('report_profit') }} where made_money
) as p
where not (s.gap_low <= s.gap_of_100 and s.gap_of_100 <= s.gap_high) or abs(s.gap_of_100 - p.gap) > 0.03
