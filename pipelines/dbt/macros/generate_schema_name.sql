{#
  Par défaut dbt préfixe les schémas (ex. "staging_marts").
  On veut les noms exacts créés par infra/postgres/init : staging, marts.
#}
{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- if custom_schema_name is none -%}
        {{ target.schema }}
    {%- else -%}
        {{ custom_schema_name | trim }}
    {%- endif -%}
{%- endmacro %}
