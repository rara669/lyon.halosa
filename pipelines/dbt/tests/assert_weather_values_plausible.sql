-- Valeurs physiquement impossibles à Lyon → bug de parsing ou de source.
select observed_at, temperature_c, precipitation_mm, wind_speed_kmh
from {{ ref('fct_weather_hourly') }}
where temperature_c not between -30 and 50
   or precipitation_mm < 0
   or wind_speed_kmh not between 0 and 250
