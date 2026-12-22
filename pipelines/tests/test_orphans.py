import dagster as dg

from lyon_pipelines.orphans import cancel_orphan_runs


def test_only_active_runs_are_released():
    @dg.job
    def empty():
        pass

    S = dg.DagsterRunStatus
    with dg.DagsterInstance.ephemeral() as instance:
        runs = {
            s: instance.create_run_for_job(empty, status=s)
            for s in (S.NOT_STARTED, S.STARTING, S.STARTED, S.CANCELING, S.SUCCESS, S.FAILURE)
        }
        released = cancel_orphan_runs(instance)
        assert set(released) == {runs[s].run_id for s in (S.STARTING, S.STARTED, S.CANCELING)}
        for status, run in runs.items():
            expected = S.CANCELED if run.run_id in released else status
            assert instance.get_run_by_id(run.run_id).status == expected
        assert cancel_orphan_runs(instance) == []
