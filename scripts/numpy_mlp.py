from __future__ import annotations

from typing import Any

import numpy as np


def sigmoid(values: np.ndarray) -> np.ndarray:
    clipped = np.clip(values, -50.0, 50.0)
    return 1.0 / (1.0 + np.exp(-clipped))


def fit_scaler(features: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    mean = features.mean(axis=0)
    std = features.std(axis=0)
    std = np.where(std < 1e-8, 1.0, std)
    return mean.astype("float64"), std.astype("float64")


def transform_features(
    features: np.ndarray, mean: np.ndarray, std: np.ndarray
) -> np.ndarray:
    return (np.asarray(features, dtype="float64") - mean) / std


def _init_params(
    n_features: int, hidden_size: int, seed: int
) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    return {
        "W1": rng.normal(0.0, np.sqrt(2.0 / n_features), (n_features, hidden_size)),
        "b1": np.zeros(hidden_size, dtype="float64"),
        "W2": rng.normal(0.0, np.sqrt(1.0 / hidden_size), (hidden_size, 1)),
        "b2": np.zeros(1, dtype="float64"),
    }


def _forward(
    params: dict[str, np.ndarray], features: np.ndarray
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    z1 = features @ params["W1"] + params["b1"]
    a1 = np.maximum(z1, 0.0)
    z2 = a1 @ params["W2"] + params["b2"]
    return z1, a1, z2


def _backward(
    params: dict[str, np.ndarray],
    features: np.ndarray,
    z1: np.ndarray,
    a1: np.ndarray,
    output_gradient: np.ndarray,
) -> dict[str, np.ndarray]:
    batch_size = features.shape[0]
    dW2 = a1.T @ output_gradient / batch_size
    db2 = output_gradient.sum(axis=0) / batch_size
    da1 = output_gradient @ params["W2"].T
    dz1 = da1 * (z1 > 0.0)
    dW1 = features.T @ dz1 / batch_size
    db1 = dz1.sum(axis=0) / batch_size
    return {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}


def _adam_step(
    params: dict[str, np.ndarray],
    gradients: dict[str, np.ndarray],
    state: dict[str, dict[str, np.ndarray]],
    step: int,
    learning_rate: float,
    weight_decay: float,
) -> dict[str, np.ndarray]:
    beta1 = 0.9
    beta2 = 0.999
    epsilon = 1e-8
    updated: dict[str, np.ndarray] = {}
    for key in params:
        gradient = gradients[key] + weight_decay * params[key]
        state[key]["m"] = beta1 * state[key]["m"] + (1.0 - beta1) * gradient
        state[key]["v"] = beta2 * state[key]["v"] + (1.0 - beta2) * gradient * gradient
        m_hat = state[key]["m"] / (1.0 - beta1**step)
        v_hat = state[key]["v"] / (1.0 - beta2**step)
        updated[key] = params[key] - learning_rate * m_hat / (np.sqrt(v_hat) + epsilon)
    return updated


def _initial_state(params: dict[str, np.ndarray]) -> dict[str, dict[str, np.ndarray]]:
    return {
        key: {"m": np.zeros_like(value), "v": np.zeros_like(value)}
        for key, value in params.items()
    }


def _bce_loss(predictions: np.ndarray, targets: np.ndarray) -> float:
    epsilon = 1e-9
    probabilities = np.clip(predictions, epsilon, 1.0 - epsilon)
    return float(
        -np.mean(targets * np.log(probabilities) + (1.0 - targets) * np.log(1.0 - probabilities))
    )


def _mse_loss(predictions: np.ndarray, targets: np.ndarray) -> float:
    return float(np.mean((predictions - targets) ** 2))


def train_classifier(
    features: np.ndarray,
    targets: np.ndarray,
    validation_features: np.ndarray,
    validation_targets: np.ndarray,
    hidden_size: int = 32,
    epochs: int = 120,
    batch_size: int = 1024,
    learning_rate: float = 0.001,
    weight_decay: float = 1e-5,
    patience: int = 15,
    seed: int = 42,
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    mean, std = fit_scaler(features)
    scaled = transform_features(features, mean, std)
    scaled_validation = transform_features(validation_features, mean, std)
    y = np.asarray(targets, dtype="float64").reshape(-1, 1)
    y_validation = np.asarray(validation_targets, dtype="float64").reshape(-1, 1)

    params = _init_params(features.shape[1], hidden_size, seed)
    state = _initial_state(params)
    best_params = {key: value.copy() for key, value in params.items()}
    best_loss = float("inf")
    best_epoch = 0
    stale_epochs = 0
    step = 0
    history: list[dict[str, float]] = []

    for epoch in range(1, epochs + 1):
        order = rng.permutation(features.shape[0])
        for start in range(0, features.shape[0], batch_size):
            indices = order[start : start + batch_size]
            batch_x = scaled[indices]
            batch_y = y[indices]
            z1, a1, z2 = _forward(params, batch_x)
            probabilities = sigmoid(z2)
            output_gradient = probabilities - batch_y
            gradients = _backward(params, batch_x, z1, a1, output_gradient)
            step += 1
            params = _adam_step(
                params, gradients, state, step, learning_rate, weight_decay
            )

        validation_probabilities = sigmoid(_forward(params, scaled_validation)[2])
        validation_loss = _bce_loss(validation_probabilities, y_validation)
        history.append({"epoch": float(epoch), "validation_loss": validation_loss})
        if validation_loss < best_loss - 1e-6:
            best_loss = validation_loss
            best_epoch = epoch
            best_params = {key: value.copy() for key, value in params.items()}
            stale_epochs = 0
        else:
            stale_epochs += 1
            if stale_epochs >= patience:
                break

    return {
        "model_type": "numpy_mlp",
        "task": "classification",
        "feature_columns": [],
        "hidden_size": hidden_size,
        "scaler_mean": mean,
        "scaler_std": std,
        "target_mean": None,
        "target_std": None,
        "params": best_params,
        "best_epoch": best_epoch,
        "best_validation_loss": best_loss,
        "history": history,
    }


def train_regressor(
    features: np.ndarray,
    targets: np.ndarray,
    validation_features: np.ndarray,
    validation_targets: np.ndarray,
    hidden_size: int = 48,
    epochs: int = 120,
    batch_size: int = 1024,
    learning_rate: float = 0.001,
    weight_decay: float = 1e-5,
    patience: int = 15,
    seed: int = 42,
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    mean, std = fit_scaler(features)
    scaled = transform_features(features, mean, std)
    scaled_validation = transform_features(validation_features, mean, std)
    target_mean = float(np.mean(targets))
    target_std = float(np.std(targets))
    if target_std < 1e-8:
        target_std = 1.0
    y = ((np.asarray(targets, dtype="float64") - target_mean) / target_std).reshape(-1, 1)
    y_validation = (
        (np.asarray(validation_targets, dtype="float64") - target_mean) / target_std
    ).reshape(-1, 1)

    params = _init_params(features.shape[1], hidden_size, seed)
    state = _initial_state(params)
    best_params = {key: value.copy() for key, value in params.items()}
    best_loss = float("inf")
    best_epoch = 0
    stale_epochs = 0
    step = 0
    history: list[dict[str, float]] = []

    for epoch in range(1, epochs + 1):
        order = rng.permutation(features.shape[0])
        for start in range(0, features.shape[0], batch_size):
            indices = order[start : start + batch_size]
            batch_x = scaled[indices]
            batch_y = y[indices]
            z1, a1, z2 = _forward(params, batch_x)
            output_gradient = 2.0 * (z2 - batch_y)
            gradients = _backward(params, batch_x, z1, a1, output_gradient)
            step += 1
            params = _adam_step(
                params, gradients, state, step, learning_rate, weight_decay
            )

        validation_predictions = _forward(params, scaled_validation)[2]
        validation_loss = _mse_loss(validation_predictions, y_validation)
        history.append({"epoch": float(epoch), "validation_loss": validation_loss})
        if validation_loss < best_loss - 1e-7:
            best_loss = validation_loss
            best_epoch = epoch
            best_params = {key: value.copy() for key, value in params.items()}
            stale_epochs = 0
        else:
            stale_epochs += 1
            if stale_epochs >= patience:
                break

    return {
        "model_type": "numpy_mlp",
        "task": "regression",
        "feature_columns": [],
        "hidden_size": hidden_size,
        "scaler_mean": mean,
        "scaler_std": std,
        "target_mean": target_mean,
        "target_std": target_std,
        "params": best_params,
        "best_epoch": best_epoch,
        "best_validation_loss": best_loss,
        "history": history,
    }


def predict_proba(model: dict[str, Any], features: np.ndarray) -> np.ndarray:
    scaled = transform_features(
        np.asarray(features, dtype="float64"), model["scaler_mean"], model["scaler_std"]
    )
    return sigmoid(_forward(model["params"], scaled)[2]).reshape(-1)


def predict(model: dict[str, Any], features: np.ndarray) -> np.ndarray:
    scaled = transform_features(
        np.asarray(features, dtype="float64"), model["scaler_mean"], model["scaler_std"]
    )
    standardized = _forward(model["params"], scaled)[2].reshape(-1)
    return standardized * model["target_std"] + model["target_mean"]


def classification_metrics(
    y_true: np.ndarray, probabilities: np.ndarray, predictions: np.ndarray
) -> dict[str, Any]:
    y_true = np.asarray(y_true, dtype="int64")
    probabilities = np.asarray(probabilities, dtype="float64")
    predictions = np.asarray(predictions, dtype="int64")
    true_positive = int(np.sum((y_true == 1) & (predictions == 1)))
    true_negative = int(np.sum((y_true == 0) & (predictions == 0)))
    false_positive = int(np.sum((y_true == 0) & (predictions == 1)))
    false_negative = int(np.sum((y_true == 1) & (predictions == 0)))
    precision = (
        true_positive / (true_positive + false_positive)
        if true_positive + false_positive
        else 0.0
    )
    recall = (
        true_positive / (true_positive + false_negative)
        if true_positive + false_negative
        else 0.0
    )
    f1 = 2.0 * precision * recall / (precision + recall) if precision + recall else 0.0
    accuracy = (
        (true_positive + true_negative) / y_true.shape[0] if y_true.shape[0] else 0.0
    )
    return {
        "n": int(y_true.shape[0]),
        "accuracy": float(accuracy),
        "precision": float(precision),
        "recall": float(recall),
        "f1": float(f1),
        "roc_auc": roc_auc_score(y_true, probabilities),
        "pr_auc": average_precision_score(y_true, probabilities),
        "positive_rate": float(y_true.mean()) if y_true.shape[0] else None,
        "predicted_positive_rate": (
            float(predictions.mean()) if predictions.shape[0] else None
        ),
        "confusion_matrix": {
            "true_negative": true_negative,
            "false_positive": false_positive,
            "false_negative": false_negative,
            "true_positive": true_positive,
        },
    }


def regression_metrics(
    y_true: np.ndarray, predictions: np.ndarray
) -> dict[str, Any]:
    y_true = np.asarray(y_true, dtype="float64")
    predictions = np.asarray(predictions, dtype="float64")
    if y_true.shape[0] == 0:
        return {"n": 0, "mae": None, "rmse": None, "r2": None}
    errors = y_true - predictions
    mae = float(np.mean(np.abs(errors)))
    rmse = float(np.sqrt(np.mean(errors * errors)))
    total = float(np.sum((y_true - y_true.mean()) ** 2))
    r2 = float(1.0 - np.sum(errors * errors) / total) if total > 0 else None
    return {"n": int(y_true.shape[0]), "mae": mae, "rmse": rmse, "r2": r2}


def roc_auc_score(y_true: np.ndarray, scores: np.ndarray) -> float | None:
    y_true = np.asarray(y_true, dtype="int64")
    scores = np.asarray(scores, dtype="float64")
    positives = int(y_true.sum())
    negatives = int(y_true.shape[0] - positives)
    if positives == 0 or negatives == 0:
        return None
    order = np.argsort(scores, kind="mergesort")
    sorted_scores = scores[order]
    ranks = np.empty(scores.shape[0], dtype="float64")
    index = 0
    while index < sorted_scores.shape[0]:
        end = index
        while (
            end + 1 < sorted_scores.shape[0]
            and sorted_scores[end + 1] == sorted_scores[index]
        ):
            end += 1
        average_rank = (index + end) / 2.0 + 1.0
        ranks[order[index : end + 1]] = average_rank
        index = end + 1
    positive_rank_sum = float(ranks[y_true == 1].sum())
    auc = (positive_rank_sum - positives * (positives + 1) / 2.0) / (
        positives * negatives
    )
    return float(auc)


def average_precision_score(y_true: np.ndarray, scores: np.ndarray) -> float | None:
    y_true = np.asarray(y_true, dtype="int64")
    scores = np.asarray(scores, dtype="float64")
    positives = int(y_true.sum())
    if positives == 0:
        return None
    order = np.argsort(-scores, kind="mergesort")
    sorted_labels = y_true[order]
    true_positives = np.cumsum(sorted_labels)
    false_positives = np.cumsum(1 - sorted_labels)
    precision = true_positives / np.maximum(true_positives + false_positives, 1)
    recall = true_positives / positives
    recall_delta = np.diff(np.concatenate(([0.0], recall)))
    return float(np.sum(recall_delta * precision))
