"""Trois façons de résoudre l'équation de Fisher-KPP en 2D.

Il faut importer ce package avant numpy et torch, sinon la limite de 4 threads ne marche pas.
"""
import os
import sys

NUM_THREADS = 4

if os.environ.get("OMP_NUM_THREADS") != str(NUM_THREADS) and {"numpy", "torch"} & sys.modules.keys():
    raise RuntimeError("importer fisher_kpp avant numpy et torch : sinon la limite de threads est ignorée")

os.environ["OMP_NUM_THREADS"] = str(NUM_THREADS)  # numpy et torch lisent cette variable quand on les importe
