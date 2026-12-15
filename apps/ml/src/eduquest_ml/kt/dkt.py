"""Deep Knowledge Tracing (Piech et al., 2015): an LSTM reads the student's (skill, correct) history
and predicts the chance of answering each skill correctly next.

Training uses PyTorch (dependency group "train"). The service never imports torch: export() writes
the weights to an .npz and dkt_infer.py runs the same forward pass in numpy.
"""

import json
from pathlib import Path

import numpy as np
import torch
from torch import nn

from .data import Dataset


class DKT(nn.Module):
    def __init__(self, n_skills: int, emb: int = 64, hidden: int = 128):
        super().__init__()
        self.n_skills = n_skills
        self.embed = nn.Embedding(2 * n_skills, emb)  # input token = skill + n_skills * correct
        self.lstm = nn.LSTM(emb, hidden, batch_first=True)
        self.out = nn.Linear(hidden, n_skills)

    def forward(self, tokens: torch.Tensor) -> torch.Tensor:
        h, _ = self.lstm(self.embed(tokens))
        return self.out(h)  # logits for every skill after each step


def _tokens(skills: np.ndarray, correct: np.ndarray, n_skills: int) -> np.ndarray:
    return skills + n_skills * correct


def _windows(ds: Dataset, max_len: int):
    """Long sequences are cut into windows for training; each window still predicts its own next steps."""
    for s in ds.seqs:
        for i in range(0, len(s.skills) - 1, max_len):
            sk, co = s.skills[i : i + max_len + 1], s.correct[i : i + max_len + 1]
            if len(sk) >= 2:
                yield sk, co


def _batch(windows, n_skills: int):
    L = max(len(sk) for sk, _ in windows) - 1
    B = len(windows)
    tok = np.zeros((B, L), dtype=np.int64)
    nxt = np.zeros((B, L), dtype=np.int64)
    tgt = np.zeros((B, L), dtype=np.float32)
    mask = np.zeros((B, L), dtype=bool)
    for b, (sk, co) in enumerate(windows):
        n = len(sk) - 1
        tok[b, :n] = _tokens(sk[:-1], co[:-1], n_skills)
        nxt[b, :n], tgt[b, :n], mask[b, :n] = sk[1:], co[1:], True
    return torch.from_numpy(tok), torch.from_numpy(nxt), torch.from_numpy(tgt), torch.from_numpy(mask)


def predict(model: DKT, ds: Dataset) -> np.ndarray:
    """P(correct) at every evaluated position, running each whole sequence (no windows)."""
    model.eval()
    out = []
    with torch.no_grad():
        for s in ds.seqs:
            tok = torch.from_numpy(_tokens(s.skills[:-1], s.correct[:-1], model.n_skills))[None]
            logits = model(tok)[0]
            out.append(torch.sigmoid(logits[torch.arange(len(s.skills) - 1), torch.from_numpy(s.skills[1:])]).numpy())
    return np.concatenate(out)


def train(train_ds: Dataset, val_ds: Dataset, *, epochs: int = 12, max_len: int = 100, batch_size: int = 64, lr: float = 1e-3, patience: int = 2, seed: int = 42, log=print):
    from sklearn.metrics import roc_auc_score

    from .data import eval_targets

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    model = DKT(train_ds.n_skills)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    lossf = nn.BCEWithLogitsLoss()
    windows = list(_windows(train_ds, max_len))
    best, best_state, bad = -1.0, None, 0
    val_y = eval_targets(val_ds)
    history = []
    for epoch in range(1, epochs + 1):
        model.train()
        order = rng.permutation(len(windows))
        total = 0.0
        for i in range(0, len(order), batch_size):
            tok, nxt, tgt, mask = _batch([windows[j] for j in order[i : i + batch_size]], train_ds.n_skills)
            logits = model(tok).gather(2, nxt.unsqueeze(-1)).squeeze(-1)
            loss = lossf(logits[mask], tgt[mask])
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            total += loss.item() * int(mask.sum())
        auc = roc_auc_score(val_y, predict(model, val_ds))
        history.append({"epoch": epoch, "train_loss": total / sum(len(sk) - 1 for sk, _ in windows), "val_auc": auc})
        log(f"epoch {epoch}: train loss {history[-1]['train_loss']:.4f}, val AUC {auc:.4f}")
        if auc > best:
            best, best_state, bad = auc, {k: v.clone() for k, v in model.state_dict().items()}, 0
        else:
            bad += 1
            if bad >= patience:
                break
    model.load_state_dict(best_state)
    return model, history


def export(model: DKT, vocab: list[str], path: Path) -> None:
    """Weights + skill vocabulary for the numpy runtime."""
    sd = {k: v.detach().numpy() for k, v in model.state_dict().items()}
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez(path, vocab=np.array(json.dumps(vocab)), **{k.replace(".", "__"): v for k, v in sd.items()})
