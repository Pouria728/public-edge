-- A share lies inside its own interval, and between nothing and everything.
select * from {{ ref('report_alert_test') }}
where not (0 <= share_low and share_low <= share_better and share_better <= share_high and share_high <= 1)
