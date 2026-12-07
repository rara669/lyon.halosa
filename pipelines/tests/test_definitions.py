import dagster as dg

from lyon_pipelines.definitions import defs


def test_definitions_load():
    """Le code location doit se charger sans erreur (assets, resources, schedules)."""
    dg.Definitions.validate_loadable(defs)
