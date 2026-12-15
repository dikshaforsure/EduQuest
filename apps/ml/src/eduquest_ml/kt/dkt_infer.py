"""DKT forward pass in numpy, so the service can serve the model without PyTorch.

Mirrors torch.nn.LSTM (gate order i, f, g, o; two bias vectors). tests/test_dkt.py checks it
against the torch model to 1e-5.
"""

import json
from pathlib import Path

import numpy as np


def _sigmoid(x):
    return 1 / (1 + np.exp(-x))


class DktRuntime:
    def __init__(self, path: Path):
        z = np.load(path)
        self.vocab: list[str] = json.loads(str(z["vocab"]))
        self.index = {s: i for i, s in enumerate(self.vocab)}
        self.E = z["embed__weight"]
        self.W_ih, self.W_hh = z["lstm__weight_ih_l0"], z["lstm__weight_hh_l0"]
        self.b = z["lstm__bias_ih_l0"] + z["lstm__bias_hh_l0"]
        self.W_out, self.b_out = z["out__weight"], z["out__bias"]
        self.H = self.W_hh.shape[1]

    @property
    def n_skills(self) -> int:
        return len(self.vocab)

    def next_correct(self, events: list[tuple[str, bool]]) -> np.ndarray | None:
        """P(correct) for every skill after reading the history. Unknown skills are skipped.
        Returns None when no event is in the vocabulary."""
        h = np.zeros(self.H)
        c = np.zeros(self.H)
        seen = False
        for skill, correct in events:
            k = self.index.get(skill)
            if k is None:
                continue
            seen = True
            x = self.E[k + self.n_skills * int(correct)]
            g = self.W_ih @ x + self.W_hh @ h + self.b
            i, f, gg, o = np.split(g, 4)
            c = _sigmoid(f) * c + _sigmoid(i) * np.tanh(gg)
            h = _sigmoid(o) * np.tanh(c)
        return _sigmoid(self.W_out @ h + self.b_out) if seen else None
