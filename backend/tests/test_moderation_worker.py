from unittest.mock import MagicMock
import pytest
from app import moderation_worker as worker


def test_worker_repeats_bounded_batches_and_stops_cleanly(monkeypatch, capsys):
    batch = MagicMock(return_value=2)
    pause = MagicMock(side_effect=KeyboardInterrupt)
    monkeypatch.setattr(worker, 'run_batch', batch)
    monkeypatch.setattr(worker, 'sleep', pause)
    worker.run()
    batch.assert_called_once()
    pause.assert_called_once_with(60)
    assert 'Reviewed 2 listings' in capsys.readouterr().out


def test_transient_failure_is_retried_without_printing_credentials(monkeypatch, capsys):
    batch = MagicMock(side_effect=[OSError('private-secret'), 0])
    monkeypatch.setattr(worker, 'run_batch', batch)
    monkeypatch.setattr(worker, 'sleep', MagicMock(side_effect=[None, KeyboardInterrupt]))
    worker.run()
    output = capsys.readouterr().out
    assert 'retry' in output
    assert 'private-secret' not in output
    assert batch.call_count == 2


def test_bad_configuration_stops_instead_of_retrying_forever(monkeypatch):
    monkeypatch.setattr(worker, 'run_batch', MagicMock(side_effect=ValueError('Configure worker')))
    with pytest.raises(ValueError, match='Configure'):
        worker.run()
