import pytest

from eduquest_ml import bkt


def test_hand_calculated_updates_match_the_typescript_model():
    # Same values as apps/api/src/services/bkt.test.ts.
    assert bkt.update(0.2, True) == pytest.approx(0.6, abs=1e-9)
    assert bkt.update(0.2, False) == pytest.approx(0.175758, abs=1e-6)


def test_prediction_and_bounds():
    assert bkt.p_correct(0.2) == pytest.approx(0.34)
    for p in (0.0, 0.5, 1.0):
        for c in (True, False):
            assert 0.0 <= bkt.update(p, c) <= 1.0


def test_replay_starts_from_the_prior():
    assert bkt.replay([]) == pytest.approx(0.2)
    assert bkt.replay([True]) == pytest.approx(0.6)
