"""
Second-opinion class-consistency check (shared by the API and analysis/warning_evaluation.py).

Fits a simple generative description of each class on the TRAINING data (mean + Ledoit-Wolf
covariance of standardised features). If an input is closer, in Mahalanobis distance, to the
training distribution of the class the model did NOT predict, a warning is raised.

It never changes the model's prediction. It was proposed after inspecting a high-confidence test
false negative, and adopted because it met pre-registered criteria on out-of-fold TRAINING
predictions (see analysis/warning_evaluation.py and models/warning_evaluation.json).
"""

import numpy as np
from sklearn.covariance import LedoitWolf


class ClassGeometry:
    def __init__(self, X, y):
        X, y = np.asarray(X, float), np.asarray(y)
        self.mu, self.sd = X.mean(0), X.std(0, ddof=1)
        self.Z, self.y = (X - self.mu) / self.sd, y
        self.cls = {c: (self.Z[y == c].mean(0), LedoitWolf().fit(self.Z[y == c]).precision_) for c in (0, 1)}

    def class_distance(self, X, classes) -> np.ndarray:
        """Mahalanobis distance of each row of X to the training distribution of the given class."""
        Z = (np.atleast_2d(np.asarray(X, float)) - self.mu) / self.sd
        classes = np.broadcast_to(np.asarray(classes), (len(Z),))
        out = np.empty(len(Z))
        for c in (0, 1):
            m = classes == c
            if m.any():
                mu, P = self.cls[c]
                D = Z[m] - mu
                out[m] = np.sqrt(np.einsum("ij,jk,ik->i", D, P, D))
        return out

    def opposite_neighbours(self, X, classes, k=10) -> np.ndarray:
        Z = (np.atleast_2d(np.asarray(X, float)) - self.mu) / self.sd
        d = ((Z[:, None, :] - self.Z[None, :, :]) ** 2).sum(-1)
        nn = np.argsort(d, axis=1)[:, :k]
        return (self.y[nn] != np.asarray(classes)[:, None]).sum(1)
