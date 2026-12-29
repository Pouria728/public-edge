-- Every share either gained or lost: the four parts make one whole.
select who from {{ ref('report_profit') }} group by who having abs(sum(share) - 1) > 0.001
