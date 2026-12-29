-- How much was read for the 20-year test.
select cast(purchases as integer) as purchases_read, cast(alerts as integer) as alerts_found
from read_json('../reports/alert_evidence.json', maximum_object_size = 50000000)
