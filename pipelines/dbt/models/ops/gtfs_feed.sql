-- Historique des chargements GTFS (source officielle ou publique) lisible par le site.
select
    loaded_at,
    source,
    sha256,
    size_bytes,
    row_counts
from {{ source('raw', 'gtfs_feed_info') }}
