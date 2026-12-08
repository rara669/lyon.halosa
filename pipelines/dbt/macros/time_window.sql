{#
  Filtre temporel des faits Vélo'v, partitionnés par jour dans Dagster.

  - Run partitionné (Dagster passe --vars '{min_ts: …, max_ts: …}') : on ne
    retraite QUE la fenêtre de la partition → backfill jour par jour possible.
  - Run incrémental classique (dbt build à la main) : depuis la dernière heure
    déjà chargée, comme avant.

  Avec la stratégie delete+insert, seules les clés recalculées sont remplacées :
  rejouer un jour dont le brut a déjà été purgé (7 jours de rétention) ne
  produit aucune ligne, donc n'efface rien. Un backfill ne peut pas détruire
  l'historique.
#}
{% macro time_window_filter(column) -%}
  {%- set min_ts = var('min_ts', none) -%}
  {%- set max_ts = var('max_ts', none) -%}
  {%- if min_ts and max_ts -%}
    and {{ column }} >= '{{ min_ts }}'::timestamptz and {{ column }} < '{{ max_ts }}'::timestamptz
  {%- elif is_incremental() -%}
    and {{ column }} >= (select coalesce(max(hour), '-infinity') from {{ this }})
  {%- endif -%}
{%- endmacro %}
