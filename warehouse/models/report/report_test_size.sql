-- How much was read for the 20-year test, and the gap a year later between the alerts and similar shares:
-- how many more of 100 had gained, with a 95% interval that draws 12 months in a row together.
select
    cast(purchases as integer) as purchases_read,
    cast(alerts as integer) as alerts_found,
    100 * profit."12m".difference.gained as gap_of_100,
    100 * profit."12m".difference.by_year.gained[1] as gap_low,
    100 * profit."12m".difference.by_year.gained[2] as gap_high
from read_json('../reports/alert_evidence.json', maximum_object_size = 50000000)
