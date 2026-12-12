{# 1 baril de pétrole = 158,987 litres #}
{% macro litres_per_barrel() -%}
    158.987
{%- endmacro %}

{# Carburants suivis (préfixe des colonnes du flux instantané, libellé, ordre d'affichage) #}
{% macro fuel_catalog() -%}
    (values
        ('gazole', 'Gazole', 1),
        ('e10', 'SP95-E10', 2),
        ('sp98', 'SP98', 3),
        ('sp95', 'SP95', 4),
        ('e85', 'E85', 5),
        ('gplc', 'GPLc', 6)
    )
{%- endmacro %}

{# Carburants dérivés du pétrole : les seuls comparés au Brent #}
{% macro petroleum_fuels() -%}
    ('gazole', 'e10', 'sp98', 'sp95')
{%- endmacro %}

{# Tableau JSON d'un payload brut, ou tableau vide si la source a renvoyé autre chose #}
{% macro json_array(expr) -%}
    case when jsonb_typeof({{ expr }}) = 'array' then {{ expr }} else '[]'::jsonb end
{%- endmacro %}

{#
  Indicateurs d'un quart d'heure du mix régional (alias r = stg_eco2mix__regional),
  avec le CO2 estimé à partir du national (alias n : colonnes co2_g_per_kwh et
  combustion_factor_g_per_kwh, voir int_eco2mix__national_factor).
  - production : somme des filières (le pompage et les batteries sont à part) ;
  - bas carbone : nucléaire + renouvelables (hydraulique, solaire, éolien, bioénergies) ;
  - CO2 estimé : facteur d'émission national des filières combustibles appliqué au
    thermique et aux bioénergies de la région (le jeu régional ne publie pas de taux).
#}
{% macro power_mix_columns(r='r', n='n') -%}
    {%- set production -%}
        (coalesce({{ r }}.nuclear_mw, 0) + coalesce({{ r }}.hydro_mw, 0) + coalesce({{ r }}.solar_mw, 0)
         + coalesce({{ r }}.wind_mw, 0) + coalesce({{ r }}.thermal_mw, 0) + coalesce({{ r }}.bioenergy_mw, 0))
    {%- endset -%}
    {%- set renewable -%}
        (coalesce({{ r }}.hydro_mw, 0) + coalesce({{ r }}.solar_mw, 0) + coalesce({{ r }}.wind_mw, 0)
         + coalesce({{ r }}.bioenergy_mw, 0))
    {%- endset -%}
    {{ r }}.measured_at,
    {{ r }}.consumption_mw,
    {{ production }} as production_mw,
    {{ r }}.nuclear_mw,
    {{ r }}.hydro_mw,
    {{ r }}.solar_mw,
    {{ r }}.wind_mw,
    {{ r }}.thermal_mw,
    {{ r }}.bioenergy_mw,
    {{ r }}.pumping_mw,
    {{ r }}.battery_mw,
    {{ r }}.exchanges_mw,
    round((coalesce({{ r }}.nuclear_mw, 0) + {{ renewable }}) / nullif({{ production }}, 0), 4)
        as low_carbon_share,
    round({{ renewable }} / nullif({{ production }}, 0), 4) as renewable_share,
    {{ production }} + coalesce({{ r }}.exchanges_mw, 0) + coalesce({{ r }}.pumping_mw, 0)
        + coalesce({{ r }}.battery_mw, 0) - {{ r }}.consumption_mw as balance_gap_mw,
    {{ n }}.co2_g_per_kwh as national_co2_g_per_kwh,
    round(
        {{ n }}.combustion_factor_g_per_kwh
        * (coalesce({{ r }}.thermal_mw, 0) + coalesce({{ r }}.bioenergy_mw, 0))
        / nullif({{ production }}, 0),
        1
    ) as estimated_co2_g_per_kwh
{%- endmacro %}
