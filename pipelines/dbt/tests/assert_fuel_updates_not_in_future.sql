{{ config(severity='warn') }}
-- Une station ne peut pas déclarer une mise à jour postérieure au moment où on l'a lue.
-- Vérifie l'interprétation de l'heure de mise à jour (heure de Paris malgré le suffixe
-- « +00:00 » de la source) : relue comme UTC, elle tomberait 1 à 2 h dans le futur.
-- Tolérance de 5 min pour les horloges des automates. Avertissement seulement : une
-- station à l'horloge déréglée ne doit pas bloquer le build.
select observation_key, price_updated_at, first_seen_at
from {{ ref('fct_fuel_price_observations') }}
where price_updated_at > first_seen_at + interval '5 minutes'
