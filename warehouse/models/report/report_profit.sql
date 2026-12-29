-- One year after buying: how many of the shares gained or lost money, next to the similar ones.
with result as (
    select profit."12m" as p from read_json('../reports/alert_evidence.json', maximum_object_size = 50000000)
),

groups_of_shares as (
    select 'Shares the bosses bought' as who, 1 as who_order, p.alerts as r from result
    union all
    select 'Similar shares', 2, p.twins from result
)

select who, who_order, 'Lost over 20%' as outcome, 1 as outcome_order, false as made_money, r.down_20 as share from groups_of_shares
union all
select who, who_order, 'Lost up to 20%', 2, false, r.down from groups_of_shares
union all
select who, who_order, 'Gained up to 20%', 3, true, r.up from groups_of_shares
union all
select who, who_order, 'Gained over 20%', 4, true, r.up_20 from groups_of_shares
