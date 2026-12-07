{{ config(severity='warn') }}
-- Fraîcheur : alerte si une source live n'a rien reçu depuis trop longtemps.
-- (Table vide = pas encore lancée → pas d'alerte.)
select 'velov_stations' as source, max(ingested_at) as last_ingested_at
from {{ source('raw', 'velov_stations') }}
having max(ingested_at) < now() - interval '30 minutes'

union all

select 'weather_forecast', max(ingested_at)
from {{ source('raw', 'weather_forecast') }}
having max(ingested_at) < now() - interval '1 hour'

union all

select 'tcl_alerts', max(ingested_at)
from {{ source('raw', 'tcl_alerts') }}
having max(ingested_at) < now() - interval '15 minutes'
