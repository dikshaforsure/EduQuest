"""Bayesian Knowledge Tracing, the same model and defaults as apps/api/src/services/bkt.ts.

Kept identical on purpose: the Node API falls back to its own copy when this service is down,
so both must give the same numbers (tests/test_bkt.py checks the hand-calculated values).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class BktParams:
    p_init: float = 0.2
    p_transit: float = 0.15
    p_guess: float = 0.2
    p_slip: float = 0.1


DEFAULT = BktParams()
MASTERED = 0.95


def update(p_known: float, correct: bool, p: BktParams = DEFAULT) -> float:
    if correct:
        hit = p_known * (1 - p.p_slip)
        posterior = hit / (hit + (1 - p_known) * p.p_guess)
    else:
        miss = p_known * p.p_slip
        posterior = miss / (miss + (1 - p_known) * (1 - p.p_guess))
    return min(1.0, max(0.0, posterior + (1 - posterior) * p.p_transit))


def p_correct(p_known: float, p: BktParams = DEFAULT) -> float:
    return p_known * (1 - p.p_slip) + (1 - p_known) * p.p_guess


def replay(answers: list[bool], p: BktParams = DEFAULT) -> float:
    pk = p.p_init
    for a in answers:
        pk = update(pk, a, p)
    return pk
