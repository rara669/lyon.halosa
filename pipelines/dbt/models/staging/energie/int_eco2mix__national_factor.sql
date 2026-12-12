{#
  Facteur d'émission des filières combustibles, quart d'heure par quart d'heure.

  RTE publie un taux de CO2 national (g par kWh produit) mais pas de taux régional.
  Le nucléaire et les renouvelables n'émettent pas de CO2 direct : toutes les émissions
  de la production française viennent du gaz, du charbon, du fioul et des bioénergies.
    émissions (g/h)     = taux_co2 × production totale
    facteur (g/kWh)     = émissions / production des filières combustibles
  Appliqué au thermique et aux bioénergies d'Auvergne-Rhône-Alpes, il donne une
  ESTIMATION de l'intensité carbone régionale (même mix combustible supposé).
#}
with ranked as (
    select
        *,
        coalesce(nuclear_mw, 0) + coalesce(hydro_mw, 0) + coalesce(solar_mw, 0)
            + coalesce(wind_mw, 0) + coalesce(gas_mw, 0) + coalesce(coal_mw, 0)
            + coalesce(oil_mw, 0) + coalesce(bioenergy_mw, 0) as production_mw,
        coalesce(gas_mw, 0) + coalesce(coal_mw, 0) + coalesce(oil_mw, 0)
            + coalesce(bioenergy_mw, 0) as combustion_mw,
        row_number() over (
            partition by measured_at order by ingested_at desc, snapshot_id desc
        ) as rn
    from {{ ref('stg_eco2mix__national') }}
    where measured_at is not null
)

select
    measured_at,
    co2_g_per_kwh,
    production_mw,
    combustion_mw,
    round(co2_g_per_kwh * production_mw / nullif(combustion_mw, 0), 1)
        as combustion_factor_g_per_kwh,
    ingested_at
from ranked
where rn = 1
