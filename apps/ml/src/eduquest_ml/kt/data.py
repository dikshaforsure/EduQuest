"""Answer sequences for knowledge tracing.

A sequence is one student's answers in time order: parallel arrays of skill index and correctness.
Models are compared on the same positions: every answer except each student's very first one,
which no history-based model can predict.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np


@dataclass
class Seq:
    skills: np.ndarray  # int, index into the vocabulary
    correct: np.ndarray  # int 0/1


@dataclass
class Dataset:
    seqs: list[Seq]
    vocab: list[str]  # skill names by index

    @property
    def n_skills(self) -> int:
        return len(self.vocab)

    def split(self, test_frac: float = 0.2, seed: int = 42) -> tuple["Dataset", "Dataset"]:
        """Split by student, so no student is in both sets."""
        order = np.random.default_rng(seed).permutation(len(self.seqs))
        cut = int(len(order) * (1 - test_frac))
        pick = lambda idx: Dataset([self.seqs[i] for i in idx], self.vocab)
        return pick(order[:cut]), pick(order[cut:])

    def n_answers(self) -> int:
        return sum(len(s.skills) for s in self.seqs)


def _build(rows: dict[str, list[tuple[str, int]]], min_len: int = 2) -> Dataset:
    vocab = sorted({skill for seq in rows.values() for skill, _ in seq})
    index = {s: i for i, s in enumerate(vocab)}
    seqs = [
        Seq(np.array([index[s] for s, _ in seq], dtype=np.int64), np.array([c for _, c in seq], dtype=np.int64))
        for seq in rows.values()
        if len(seq) >= min_len
    ]
    return Dataset(seqs, vocab)


def load_assistments(path: Path) -> Dataset:
    """ASSISTments 2009-2010 skill builder, corrected version (one row per student-problem).

    Rows without a skill are dropped. Multi-skill rows keep their combined id (e.g. "1_13") as one
    skill, the usual choice for this file. Order within a student follows order_id.
    """
    import pandas as pd

    df = pd.read_csv(path, usecols=["order_id", "user_id", "skill_id", "correct"], encoding="latin-1", low_memory=False)
    df = df.dropna(subset=["skill_id"])
    df = df[df["correct"].isin([0, 1])].sort_values(["user_id", "order_id"])
    rows: dict[str, list[tuple[str, int]]] = {}
    for user, skill, correct in zip(df["user_id"].astype(str), df["skill_id"].astype(str), df["correct"].astype(int)):
        rows.setdefault(user, []).append((skill, correct))
    return _build(rows)


def load_eduquest(path: Path) -> Dataset:
    """Export written by apps/api/scripts/export-answers.ts: pseudonymous students, skill = subjectId::chapter."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = {str(i): [(e["skill"], int(e["correct"])) for e in s["events"]] for i, s in enumerate(data["students"])}
    return _build(rows)


def eval_targets(ds: Dataset) -> np.ndarray:
    """Correctness at every evaluated position (all but each student's first answer), in a fixed order."""
    return np.concatenate([s.correct[1:] for s in ds.seqs])
