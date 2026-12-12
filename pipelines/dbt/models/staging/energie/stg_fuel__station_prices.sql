{#
  Prix à la pompe : une ligne par station, carburant et snapshot (dépivotage des
  colonnes `<carburant>_prix` / `<carburant>_maj` du flux instantané).

  Piège de la source : `<carburant>_maj` est l'heure LOCALE de mise à jour publiée avec
  un suffixe « +00:00 » (des prix y paraissent mis à jour dans le futur en UTC). On
  retire le suffixe et on la relit comme heure de Paris (util.try_local_ts).
#}
select
    r.id as snapshot_id,
    r.ingested_at,
    s ->> 'id' as station_id,
    s ->> 'cp' as postal_code,
    initcap(s ->> 'ville') as city,
    nullif(btrim(s ->> 'adresse'), '') as address,
    util.try_numeric(s -> 'geom' ->> 'lat')::double precision as latitude,
    util.try_numeric(s -> 'geom' ->> 'lon')::double precision as longitude,
    f.fuel_code,
    f.fuel_label,
    f.fuel_order,
    util.try_numeric(s ->> (f.fuel_code || '_prix')) as price_eur_l,
    util.try_local_ts(left(s ->> (f.fuel_code || '_maj'), 19)) as price_updated_at
from {{ source('raw', 'fuel_prices_lyon') }} as r
cross join lateral jsonb_array_elements({{ json_array("r.payload -> 'results'") }}) as s
cross join {{ fuel_catalog() }} as f (fuel_code, fuel_label, fuel_order)
where util.try_numeric(s ->> (f.fuel_code || '_prix')) is not null
