{# id du dernier snapshot d'une table brute (indexé → instantané) #}
{% macro latest_snapshot_id(table) -%}
    (select max(id) from {{ source('raw', table) }})
{%- endmacro %}

{# Valeur n°i (1-based) d'un tableau JSON "colonne" à la Open-Meteo #}
{% macro json_at(array_expr, idx) -%}
    ({{ array_expr }} ->> ({{ idx }} - 1)::int)
{%- endmacro %}

{# Catégorie de précipitations utilisée par toutes les analyses météo #}
{% macro precipitation_bucket(mm) -%}
    case
        when {{ mm }} is null then null
        when {{ mm }} >= 1 then 'pluie'
        when {{ mm }} > 0 then 'bruine'
        else 'sec'
    end
{%- endmacro %}

{% macro temperature_bucket(t) -%}
    case
        when {{ t }} is null then null
        when {{ t }} < 0 then '< 0 °C'
        when {{ t }} < 10 then '0–10 °C'
        when {{ t }} < 20 then '10–20 °C'
        when {{ t }} < 30 then '20–30 °C'
        else '≥ 30 °C'
    end
{%- endmacro %}

{# "25:10:30" → 90630 secondes (les heures GTFS peuvent dépasser 24 h) #}
{% macro gtfs_seconds(expr) -%}
    case
        when {{ expr }} ~ '^\s*\d{1,3}:\d{2}(:\d{2})?\s*$' then
            split_part(btrim({{ expr }}), ':', 1)::int * 3600
            + split_part(btrim({{ expr }}), ':', 2)::int * 60
            + coalesce(nullif(split_part(btrim({{ expr }}), ':', 3), '')::int, 0)
    end
{%- endmacro %}

{# 90630 → "01:10" (affichage ; le lendemain reste visible via departure_s >= 86400) #}
{% macro seconds_to_hhmm(expr) -%}
    lpad((({{ expr }} / 3600) % 24)::text, 2, '0') || ':' || lpad((({{ expr }} % 3600) / 60)::text, 2, '0')
{%- endmacro %}

{# Indice européen de qualité de l'air (EAQI) → libellé de l'échelle française Atmo #}
{% macro aqi_label(aqi) -%}
    case
        when {{ aqi }} is null then null
        when {{ aqi }} <= 20 then 'bon'
        when {{ aqi }} <= 40 then 'moyen'
        when {{ aqi }} <= 60 then 'dégradé'
        when {{ aqi }} <= 80 then 'mauvais'
        when {{ aqi }} <= 100 then 'très mauvais'
        else 'extrêmement mauvais'
    end
{%- endmacro %}

{# Type de jour (heure de Lyon) des modèles de prévision Vélo'v #}
{% macro day_type(ts) -%}
    case extract(isodow from ({{ ts }}) at time zone 'Europe/Paris')
        when 6 then 'samedi'
        when 7 then 'dimanche'
        else 'semaine'
    end
{%- endmacro %}
