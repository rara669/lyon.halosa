from lyon_pipelines.assets.ops import catalog_category


def test_every_gtfs_table_is_tcl():
    # raw.gtfs_agency et raw.gtfs_frequencies ne sont pas déclarées dans dbt
    for name in ["gtfs_agency", "gtfs_frequencies", "gtfs_routes", "gtfs_feed_info"]:
        assert catalog_category("raw", name, None) == "tcl"
        assert catalog_category("raw", name, "tcl") == "tcl"
    # le modèle ops.gtfs_feed hérite de la catégorie « plateforme » du dossier ops
    assert catalog_category("ops", "gtfs_feed", "plateforme") == "tcl"


def test_dbt_category_wins_otherwise():
    assert catalog_category("raw", "tcl_alerts", "tcl") == "tcl"
    assert catalog_category("raw", "fuel_prices_lyon", "energie") == "energie"
    assert catalog_category("marts", "live_velov_summary", "live") == "live"


def test_undeclared_raw_table_falls_back_on_its_prefix():
    assert catalog_category("raw", "tcl_new_feed", None) == "tcl"
    assert catalog_category("raw", "velov_something", None) == "velov"
    assert catalog_category("raw", "unknown_table", None) == "plateforme"
    assert catalog_category("ops", "pipeline_runs", None) == "plateforme"
