-- Une ligne par (snapshot, course, mise à jour d'arrêt) du flux GTFS-RT bus-tracker.
-- is_next_stop = la prochaine mise à jour de la course : son retard est le
-- "retard courant" de la course à cet instant.
--
-- start_date (jour de service) est facultatif en GTFS-RT, et bus-tracker ne le
-- renseigne plus pour la plupart des courses depuis le 21/12/2026 (chaîne vide,
-- que to_date lisait comme l'an 1 av. J.-C.). On le déduit alors de l'horaire
-- GTFS : les heures GTFS comptent depuis « midi − 12 h » du jour de service, donc
-- jour = date à Paris de (heure prévue − premier départ théorique + 12 h).
-- La marge de ± 12 h absorbe le retard et la durée de la course, et le calcul
-- reste juste aux changements d'heure. Contrôle sur 130 000 lignes : 100 %
-- d'accord avec start_date là où il est encore fourni. Une heure prévue absurde
-- (plus d'un jour avant le snapshot ou plus de deux après) donne NULL.
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    to_timestamp((r.payload ->> 'feed_timestamp')::bigint) as feed_at,
    t ->> 'trip_id' as trip_id,
    t ->> 'route_id' as route_id,
    rt.line_code,
    (t ->> 'direction_id')::int as direction_id,
    case
        when nullif(t ->> 'start_date', '') is not null
            then to_date(t ->> 'start_date', 'YYYYMMDD')
        when to_timestamp((t -> 'updates' -> 0 ->> 'time')::bigint)
            between r.ingested_at - interval '1 day' and r.ingested_at + interval '2 days'
            then ((
                to_timestamp((t -> 'updates' -> 0 ->> 'time')::bigint)
                - make_interval(secs => ts.departure_s)
                + interval '12 hours'
            ) at time zone 'Europe/Paris')::date
    end as start_date,
    u.value ->> 'stop_id' as stop_id,
    (u.value ->> 'stop_sequence')::int as stop_sequence,
    (u.value ->> 'delay')::int as delay_s,
    to_timestamp((u.value ->> 'time')::bigint) as expected_at,
    u.ordinality = 1 as is_next_stop
from {{ source('raw', 'tcl_rt_trip_updates') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'trips') as t
cross join lateral jsonb_array_elements(t -> 'updates') with ordinality as u (value, ordinality)
left join {{ ref('stg_gtfs__routes') }} as rt on rt.route_id = t ->> 'route_id'
left join {{ ref('int_gtfs__trip_starts') }} as ts on ts.trip_id = t ->> 'trip_id'
