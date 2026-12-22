{#
  Vues et tables mises à jour SUR PLACE, sans coupure pour le site.

  Par défaut, dbt-postgres remplace un objet en trois temps : il construit le
  nouveau, renomme l'ancien, puis `drop ... cascade` l'ancien. Ce cascade supprime
  aussi toutes les vues qui le lisent : à chaque `dbt build` horaire, les
  marts.live_* disparaissaient plus d'une minute, et le site affichait
  « Données momentanément indisponibles ».

  Ici, tant que les colonnes ne changent pas :
    - une vue est remplacée par `create or replace view` (même objet, donc rien
      de ce qui en dépend n'est supprimé) ;
    - une table lue par des vues est vidée et remplie dans UNE transaction. `delete`
      et non `truncate` : les lecteurs voient l'ancien contenu jusqu'au commit,
      sans attendre.
  Si les colonnes ou le nombre d'index changent, ou avec --full-refresh, on revient au
  comportement par défaut de dbt.
#}

{# Colonnes d'une relation, dans l'ordre : « nom type », types avec leur précision #}
{% macro relation_signature(relation) %}
  {% set rows = run_query(
    "select a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attcollation::text"
    ~ " from pg_attribute as a where a.attrelid = '" ~ relation ~ "'::regclass"
    ~ " and a.attnum > 0 and not a.attisdropped order by a.attnum"
  ) %}
  {{ return(rows.columns[0].values() | list) }}
{% endmacro %}

{# Vrai si au moins une vue lit cette relation #}
{% macro has_dependent_views(relation) %}
  {% set rows = run_query(
    "select count(*) from pg_depend as d join pg_rewrite as r on r.oid = d.objid"
    ~ " where d.classid = 'pg_rewrite'::regclass and d.refclassid = 'pg_class'::regclass"
    ~ " and d.refobjid = '" ~ relation ~ "'::regclass and r.ev_class <> d.refobjid"
  ) %}
  {{ return(rows.columns[0].values()[0] | int > 0) }}
{% endmacro %}

{% macro index_count(relation) %}
  {% set rows = run_query("select count(*) from pg_index where indrelid = '" ~ relation ~ "'::regclass") %}
  {{ return(rows.columns[0].values()[0] | int) }}
{% endmacro %}

{% materialization view, adapter='postgres' %}
  {%- set existing = load_cached_relation(this) -%}
  {%- if existing is none or not existing.is_view or should_full_refresh() -%}
    {{ return(dbt.materialization_view_default()) }}
  {%- endif -%}

  {%- set target = this.incorporate(type='view') -%}
  {%- set probe = make_intermediate_relation(target) -%}
  {{ drop_relation_if_exists(load_cached_relation(probe)) }}
  {% call statement('probe') -%}
    {{ get_create_view_as_sql(probe, sql) }}
  {%- endcall %}
  {%- set old_columns = relation_signature(existing) -%}
  {%- set new_columns = relation_signature(probe) -%}
  {% do adapter.drop_relation(probe) %}

  {# `create or replace view` accepte des colonnes ajoutées à la fin, rien d'autre #}
  {%- if new_columns[:old_columns | length] != old_columns -%}
    {{ return(dbt.materialization_view_default()) }}
  {%- endif -%}

  {{ run_hooks(pre_hooks, inside_transaction=False) }}
  {{ run_hooks(pre_hooks, inside_transaction=True) }}
  {% call statement('main') -%}
    {{ get_create_view_as_sql(target, sql) | replace('create view', 'create or replace view', 1) }}
  {%- endcall %}
  {% do apply_grants(target, config.get('grants'), should_revoke=True) %}
  {% do persist_docs(target, model) %}
  {{ run_hooks(post_hooks, inside_transaction=True) }}
  {{ adapter.commit() }}
  {{ run_hooks(post_hooks, inside_transaction=False) }}
  {{ return({'relations': [target]}) }}
{% endmaterialization %}

{% materialization table, adapter='postgres' %}
  {%- set existing = load_cached_relation(this) -%}
  {%- if existing is none or not existing.is_table or should_full_refresh()
        or not has_dependent_views(existing)
        or index_count(existing) != config.get('indexes', []) | length -%}
    {{ return(dbt.materialization_table_default()) }}
  {%- endif -%}

  {%- set target = this.incorporate(type='table') -%}
  {%- set staged = make_intermediate_relation(target) -%}
  {{ drop_relation_if_exists(load_cached_relation(staged)) }}
  {{ run_hooks(pre_hooks, inside_transaction=False) }}
  {{ run_hooks(pre_hooks, inside_transaction=True) }}
  {% call statement('staged') -%}
    {{ get_create_table_as_sql(False, staged, sql) }}
  {%- endcall %}

  {%- if relation_signature(staged) != relation_signature(existing) -%}
    {% do adapter.drop_relation(staged) %}
    {{ return(dbt.materialization_table_default()) }}
  {%- endif -%}

  {% call statement('main') -%}
    delete from {{ target }};
    insert into {{ target }} select * from {{ staged }};
  {%- endcall %}
  {% do adapter.drop_relation(staged) %}
  {% do apply_grants(target, config.get('grants'), should_revoke=True) %}
  {% do persist_docs(target, model) %}
  {{ run_hooks(post_hooks, inside_transaction=True) }}
  {{ adapter.commit() }}
  {{ run_hooks(post_hooks, inside_transaction=False) }}
  {{ return({'relations': [target]}) }}
{% endmaterialization %}
