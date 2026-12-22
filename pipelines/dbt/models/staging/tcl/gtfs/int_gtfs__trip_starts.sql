{#
  Premier départ théorique de chaque course du GTFS, en secondes depuis
  « midi − 12 h » de son jour de service (peut dépasser 86 400).

  Sert à déduire le jour de service d'une course du flux temps réel quand
  celui-ci ne le donne pas (voir stg_tcl_rt__trip_updates). Table indexée :
  la vue temps réel la joint à chaque lecture, et l'index unique permet à
  PostgreSQL de supprimer la jointure dans les vues live qui n'en ont pas besoin.
#}
{{ config(materialized='table', indexes=[{'columns': ['trip_id'], 'unique': True}]) }}

select distinct on (trip_id) trip_id, departure_s
from {{ ref('stg_gtfs__stop_times') }}
where departure_s is not null
order by trip_id, stop_sequence
