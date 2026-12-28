-- Every trade with a price must arrive in the report tables. A company that is new today joins the next night.
{{ config(severity = 'warn') }}
select clean_rows, report_rows from (
    select
        (select count(*) from {{ ref('clean_trades') }} where value_usd > 0) as clean_rows,
        (select count(*) from {{ ref('fact_trades') }}) as report_rows
) where clean_rows <> report_rows
