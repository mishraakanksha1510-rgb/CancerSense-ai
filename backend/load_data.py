"""
load_data.py - Load, validate and clean the UCI Wisconsin Diagnostic Breast Cancer (WDBC) dataset.

Source: https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic
Input : dataset/wdbc.data   (raw file, no header row, 32 columns)
Output: dataset/cleaned_data.csv, dataset/split_indices.json

Run:  python load_data.py
"""

import json
from pathlib import Path

import pandas as pd
from sklearn.model_selection import train_test_split

from app.config import (
    CLEAN_DATA_PATH, COLUMN_NAMES, DATASET_URL, FEATURE_NAMES, LABEL_MAP,
    RANDOM_STATE, RAW_DATA_PATH, SPLIT_PATH, TARGET, TEST_SIZE,
)

RAW_PATH = RAW_DATA_PATH
CLEAN_PATH = CLEAN_DATA_PATH

EXPECTED_ROWS = 569
DOWNLOAD_HELP = (
    "The WDBC dataset file was not found at {path}.\n"
    "Download it from the official UCI repository:\n"
    f"  {DATASET_URL}\n"
    "Click 'Download', unzip the archive and copy 'wdbc.data' to backend/dataset/wdbc.data.\n"
    "No substitute dataset is used."
)


class DatasetNotFoundError(FileNotFoundError):
    pass


def load_raw(path: Path = RAW_PATH) -> pd.DataFrame:
    if not path.exists():
        raise DatasetNotFoundError(DOWNLOAD_HELP.format(path=path))
    df = pd.read_csv(path, header=None, names=COLUMN_NAMES)
    if df.shape[1] != 32:
        raise ValueError(f"Expected 32 columns, got {df.shape[1]}")
    return df


def validate(df: pd.DataFrame, label: str) -> None:
    print(f"\n--- Validation: {label} ---")
    print(f"Shape (rows, columns): {df.shape}")
    missing = df.isnull().sum()
    print(f"Total missing values : {int(missing.sum())}")
    if missing.sum() > 0:
        print(missing[missing > 0])
    print(f"Duplicate rows       : {int(df.duplicated().sum())}")


def clean(df: pd.DataFrame) -> pd.DataFrame:
    # Duplicate patient IDs would mean the same sample appears twice.
    print(f"\nDuplicate IDs before dropping ID column: {int(df['id'].duplicated().sum())}")
    df = df.drop(columns=["id"])

    unexpected = set(df[TARGET].unique()) - set(LABEL_MAP)
    if unexpected:
        raise ValueError(f"Unexpected diagnosis labels: {unexpected}")
    df[TARGET] = df[TARGET].map(LABEL_MAP).astype(int)

    non_numeric = [c for c in FEATURE_NAMES if not pd.api.types.is_numeric_dtype(df[c])]
    if non_numeric:
        raise ValueError(f"Non-numeric feature columns: {non_numeric}")
    if df[FEATURE_NAMES].isnull().any().any():
        raise ValueError("Dataset contains missing feature values")
    return df


def load_features_target(path: Path = RAW_PATH) -> tuple[pd.DataFrame, pd.Series]:
    """Return (X, y) with the exact 30 features in official order; y: 0=Benign, 1=Malignant."""
    df = clean(load_raw(path))
    if len(df) != EXPECTED_ROWS:
        print(f"WARNING: expected {EXPECTED_ROWS} rows, found {len(df)}")
    return df[FEATURE_NAMES].astype(float), df[TARGET]


def split_train_test(X: pd.DataFrame, y: pd.Series):
    """Stratified, reproducible split. The test set is only used for final evaluation."""
    return train_test_split(
        X, y, test_size=TEST_SIZE, stratify=y, random_state=RANDOM_STATE
    )


def main() -> None:
    print(f"Loading raw data from: {RAW_PATH}")
    raw = load_raw()
    validate(raw, "raw data")

    df = clean(raw)
    validate(df, "cleaned data")

    print(f"\nNumber of features: {len(FEATURE_NAMES)}")
    counts = df[TARGET].value_counts().sort_index()
    print("Class distribution (0 = Benign, 1 = Malignant):")
    for cls, n in counts.items():
        print(f"  {cls}: {n} ({n / len(df) * 100:.2f}%)")

    X, y = df[FEATURE_NAMES], df[TARGET]
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    print(f"\nStratified split (test_size={TEST_SIZE}, random_state={RANDOM_STATE}):")
    for name, part in (("train", y_train), ("test", y_test)):
        print(f"  {name}: {len(part)} rows | benign={int((part == 0).sum())} "
              f"malignant={int((part == 1).sum())} ({part.mean() * 100:.2f}% malignant)")
    SPLIT_PATH.write_text(json.dumps(
        {"random_state": RANDOM_STATE, "test_size": TEST_SIZE,
         "train_index": [int(i) for i in X_train.index],
         "test_index": [int(i) for i in X_test.index]}, indent=1))
    print(f"Saved split row indices to: {SPLIT_PATH}")

    df.to_csv(CLEAN_PATH, index=False)
    print(f"Saved cleaned data to: {CLEAN_PATH}")


if __name__ == "__main__":
    main()
