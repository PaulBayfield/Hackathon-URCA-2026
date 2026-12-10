#!/usr/bin/env python3
"""Export des résultats des algorithmes vers le contrat de données du front.

Bibliothèque standard uniquement (Python >= 3.9). Les tableaux numpy sont
acceptés partout où une grille est attendue (via ``.tolist()``).

Contrat : src/front/src/data/types.ts et src/front/public/data/schema.json.
Documentation : src/front/docs/DATA_CONTRACT.md.

Utilisation typique (algo 1, une configuration) ::

    import export_results as er

    er.init_results("data/results.json", config_mode="pairs")   # une seule fois
    idle = er.codecarbon_idle_power("idle/emissions.csv")
    cc, durs = er.codecarbon_from_csv("algo1_lu_n64/emissions.csv",
                                      loop_count=40, idle_power_w=idle, last=5)
    jp_idle = er.joule_idle_power("idle/joule.json")
    jp, _ = er.joule_from_json(["jp_rep1.json", ..., "jp_rep5.json"],
                               loop_count=40, idle_power_w=jp_idle)
    er.add_run("data/results.json", algo="algo1", variant="lu", n=64, nt=200,
               durations_s=durs, error_l2_rel=0.0053, codecarbon=cc, joule=jp,
               loop_count=40)

Ligne de commande ::

    python export_results.py merge  results.json algo1.json algo2.json algo3.json
    python export_results.py check  results.json
    python export_results.py codecarbon emissions.csv --loop 40 [--idle idle.csv]
    python export_results.py joule  rep1.json rep2.json --loop 40 [--idle idle.json]
"""
from __future__ import annotations

import csv
import datetime as _dt
import json
import math
import os
import platform
import re
import sys
import tempfile
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

SCHEMA_VERSION = "1.0.0"
J_PER_KWH = 3.6e6
VALIDITY_THRESHOLD = 0.05
CARBON_INTENSITY_FRA = 41.44  # gCO2eq/kWh, CodeCarbon 3.3 (global_energy_mix.json, FRA)

ALGOS = ("algo1", "algo2", "algo3")
PHASES = ("solve", "train", "infer")
# Composantes prises en compte dans le total de chaque outil.
# Joule : core et uncore sont inclus dans package, psys englobe tout -> exclus du total.
TOTAL_COMPONENTS = {
    "codecarbon": ("cpu", "ram", "gpu"),
    "jouleProfiler": ("package", "dram"),
}

DEFAULT_ALGORITHMS = [
    {
        "id": "algo1", "name": "Différences finies",
        "method": "Crank-Nicolson en diffusion, Euler explicite en réaction, grille régulière (n-1)² inconnues.",
        "variants": [
            {"id": "naive", "label": "Naïf", "role": "baseline",
             "description": "Le système linéaire est résolu entièrement à chaque pas de temps."},
            {"id": "lu", "label": "Optimisé (LU)", "role": "optimized",
             "description": "La matrice est factorisée une seule fois ; chaque pas ne fait que deux descentes triangulaires."},
        ],
    },
    {
        "id": "algo2", "name": "Éléments finis P1",
        "method": "Maillage triangulaire du carré [0,1]², même schéma en temps.",
        "variants": [
            {"id": "consistent", "label": "Masse consistante", "role": "baseline",
             "description": "Matrice de masse exacte (creuse, non diagonale)."},
            {"id": "lumped", "label": "Masse lumpée", "role": "optimized",
             "description": "Matrice de masse diagonale : produits et réaction moins chers."},
        ],
    },
    {
        "id": "algo3", "name": "PINN (ScimBa)",
        "method": "Réseau de neurones entraîné sur le résidu de l’EDP ; bord et condition initiale imposés dans l’architecture.",
        "variants": [
            {"id": "small", "label": "Petit réseau", "role": "size"},
            {"id": "large", "label": "Grand réseau", "role": "size"},
        ],
    },
]


# --------------------------------------------------------------------------- #
# Utilitaires                                                                 #
# --------------------------------------------------------------------------- #
def _now() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat()


def _round(x: float, digits: int = 6) -> float:
    if x == 0 or not math.isfinite(x):
        return 0.0 if not math.isfinite(x) else x
    return float(f"{x:.{digits}g}")


def stat(values: Iterable[float], digits: int = 6) -> Dict[str, Any]:
    """Médiane / min / max (+ valeurs brutes) d'une liste de répétitions."""
    vals = [float(v) for v in values]
    if not vals:
        raise ValueError("stat() : liste vide")
    s = sorted(vals)
    k = len(s)
    med = s[k // 2] if k % 2 else 0.5 * (s[k // 2 - 1] + s[k // 2])
    return {"median": _round(med, digits), "min": _round(s[0], digits),
            "max": _round(s[-1], digits), "values": [_round(v, digits) for v in vals]}


def relative_l2(u: Any, u_ref: Any) -> float:
    """||u - u_ref||_2 / ||u_ref||_2 sur deux grilles de même forme (listes ou numpy)."""
    a, b = _flatten(u), _flatten(u_ref)
    if len(a) != len(b):
        raise ValueError(f"formes différentes : {len(a)} vs {len(b)} valeurs")
    num = sum((x - y) ** 2 for x, y in zip(a, b))
    den = sum(y * y for y in b)
    return math.sqrt(num / den)


def _flatten(g: Any) -> List[float]:
    if hasattr(g, "tolist"):
        g = g.tolist()
    out: List[float] = []
    stack = [g]
    while stack:
        x = stack.pop()
        if isinstance(x, (list, tuple)):
            stack.extend(reversed(x))
        else:
            out.append(float(x))
    return out


def load(path: str) -> Dict[str, Any]:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path: str, data: Dict[str, Any], indent: Optional[int] = 2) -> None:
    """Écriture atomique (fichier temporaire + rename) : nginx ne sert jamais un JSON à moitié écrit."""
    d = os.path.dirname(os.path.abspath(path))
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            # Sans indentation (fields.json, ~200 000 valeurs) : séparateurs compacts.
            seps = None if indent is not None else (",", ":")
            json.dump(data, f, ensure_ascii=False, indent=indent, separators=seps)
            f.write("\n")
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


# --------------------------------------------------------------------------- #
# Matériel                                                                    #
# --------------------------------------------------------------------------- #
def detect_hardware() -> Dict[str, Any]:
    """Infos machine (Linux : /proc/cpuinfo, /proc/meminfo)."""
    cpu_model, physical = platform.processor() or "inconnu", None
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as f:
            txt = f.read()
        m = re.search(r"model name\s*:\s*(.+)", txt)
        if m:
            cpu_model = m.group(1).strip()
        cores = set(re.findall(r"physical id\s*:\s*(\d+)[\s\S]*?core id\s*:\s*(\d+)", txt))
        physical = len(cores) or None
    except OSError:
        pass
    ram_gb = 0.0
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            m = re.search(r"MemTotal:\s*(\d+)", f.read())
            ram_gb = round(int(m.group(1)) / 1024 / 1024, 1) if m else 0.0
    except OSError:
        pass
    logical = os.cpu_count() or 1
    return {
        "hostname": platform.node(),
        "cpuModel": cpu_model,
        "physicalCores": physical or logical,
        "logicalCpus": logical,
        "ramGb": ram_gb,
        "os": platform.platform(),
        "pythonVersion": platform.python_version(),
        "gpu": None,
    }


# --------------------------------------------------------------------------- #
# results.json                                                                #
# --------------------------------------------------------------------------- #
def init_results(path: str, *, config_mode: str = "pairs", hardware: Optional[Dict[str, Any]] = None,
                 carbon_intensity: float = CARBON_INTENSITY_FRA, codecarbon_version: Optional[str] = None,
                 joule_version: Optional[str] = None, rapl_domains: Optional[Sequence[str]] = None,
                 rapl_backend: str = "perf", sanity: Optional[Dict[str, float]] = None,
                 overwrite: bool = False) -> Dict[str, Any]:
    """Crée un results.json vide (ne fait rien s'il existe, sauf overwrite=True)."""
    if os.path.exists(path) and not overwrite:
        return load(path)
    problem: Dict[str, Any] = {
        "equation": "fisher-kpp", "domain": [0, 1, 0, 1],
        "D": 0.002, "rho": 1.0, "T": 4.0, "sigma": 0.08, "A": 0.5, "boundary": "dirichlet-0",
        "reference": {"algo": "algo1", "variant": "lu", "n": 128, "nt": 400, "controlPoints": 129},
        "validityThreshold": VALIDITY_THRESHOLD,
    }
    if sanity:
        problem["sanity"] = sanity
    data = {
        "schemaVersion": SCHEMA_VERSION,
        "meta": {"generatedAt": _now(), "isMock": False, "generator": "integration/export_results.py"},
        "problem": problem,
        "protocol": {
            "repetitions": 5, "aggregate": "median", "threads": 4, "seed": 0, "idleSubtracted": True,
            "codecarbon": {
                **({"version": codecarbon_version} if codecarbon_version else {}),
                "measurePowerSecs": 1, "trackingMode": "machine", "offline": True,
                "countryIsoCode": "FRA", "carbonIntensity": carbon_intensity,
                "carbonIntensitySource": "CodeCarbon, global_energy_mix.json (FRA), mode offline",
            },
            "jouleProfiler": {
                **({"version": joule_version} if joule_version else {}),
                "backend": rapl_backend,
                "raplDomains": list(rapl_domains or []),
                "tokenPattern": "__[A-Z0-9_]+__",
            },
            "configMode": config_mode,
            "grids": [32, 64, 128],
            "timeSteps": [100, 200, 400],
        },
        "hardware": hardware or detect_hardware(),
        "algorithms": DEFAULT_ALGORITHMS,
        "runs": [],
        "files": {"fields": "fields.json", "training": "training.json", "equivalents": "equivalents.json"},
    }
    save(path, data)
    return data


def make_run_id(algo: str, variant: str, phase: str = "solve", n: Optional[int] = None,
                nt: Optional[int] = None, iterations: Optional[int] = None) -> str:
    if algo == "algo3":
        return f"{algo}-{variant}-{phase}-it{iterations}"
    return f"{algo}-{variant}-n{n}-nt{nt}"


def tool_measurement(tool: str, components_net_j: Dict[str, Sequence[float]], *,
                     durations_s: Sequence[float], carbon_intensity: float = CARBON_INTENSITY_FRA,
                     components_raw_j: Optional[Dict[str, Sequence[float]]] = None,
                     idle_power_w: Optional[Dict[str, float]] = None,
                     modeled: Sequence[str] = ()) -> Dict[str, Any]:
    """Construit un ToolMeasurement à partir d'énergies par répétition (J, par exécution).

    tool : 'codecarbon' ou 'jouleProfiler'.
    components_net_j : {composante: [J rep1, J rep2, ...]} déjà nettes du repos.
    """
    if tool not in TOTAL_COMPONENTS:
        raise ValueError(f"outil inconnu : {tool}")
    reps = len(durations_s)
    keys = [k for k in TOTAL_COMPONENTS[tool] if k in components_net_j]
    if not keys:
        raise ValueError(f"{tool} : aucune composante parmi {TOTAL_COMPONENTS[tool]}")
    total = [sum(components_net_j[k][r] for k in keys) for r in range(reps)]
    comps: Dict[str, Any] = {}
    for k, vals in components_net_j.items():
        c: Dict[str, Any] = {"netJ": stat(vals)}
        if components_raw_j and k in components_raw_j:
            c["rawJ"] = stat(components_raw_j[k])
        if k in modeled:
            c["modeled"] = True
        comps[k] = c
    out: Dict[str, Any] = {"totalJ": stat(total)}
    if components_raw_j and all(k in components_raw_j for k in keys):
        out["rawTotalJ"] = stat([sum(components_raw_j[k][r] for k in keys) for r in range(reps)])
    if idle_power_w:
        out["idlePowerW"] = {k: _round(v, 4) for k, v in idle_power_w.items()}
    out["components"] = comps
    med_d = stat(durations_s)["median"]
    if med_d > 0:
        out["meanPowerW"] = _round(out["totalJ"]["median"] / med_d, 4)
    out["co2G"] = stat([j / J_PER_KWH * carbon_intensity for j in total])
    return out


def add_run(path: str, *, algo: str, variant: str, durations_s: Sequence[float], error_l2_rel: float,
            phase: str = "solve", n: Optional[int] = None, nt: Optional[int] = None,
            codecarbon: Optional[Dict[str, Any]] = None, joule: Optional[Dict[str, Any]] = None,
            loop_count: int = 1, pinn: Optional[Dict[str, Any]] = None,
            training_run_id: Optional[str] = None, run_id: Optional[str] = None,
            invalid_reason: Optional[str] = None, notes: Optional[str] = None,
            is_reference: bool = False) -> Dict[str, Any]:
    """Ajoute (ou remplace, même id) un run dans results.json.

    durations_s : durée d'UNE exécution pour chaque répétition (s).
    error_l2_rel : erreur L2 relative à t=T sur les 129x129 points de contrôle.
    pinn : dict PinnParams (hiddenLayers, activation, parameters, iterations,
           optimizer, learningRate, collocationPoints, inferencePoints).
    """
    if algo not in ALGOS:
        raise ValueError(f"algo doit être dans {ALGOS}")
    if phase not in PHASES:
        raise ValueError(f"phase doit être dans {PHASES}")
    if not codecarbon and not joule:
        raise ValueError("au moins une mesure (codecarbon ou joule) est requise")
    if algo != "algo3" and (n is None or nt is None):
        raise ValueError("n et nt sont requis pour les algos 1 et 2")
    data = load(path) if os.path.exists(path) else init_results(path)
    threshold = data["problem"].get("validityThreshold", VALIDITY_THRESHOLD)
    rid = run_id or make_run_id(algo, variant, phase, n, nt, (pinn or {}).get("iterations"))
    valid = float(error_l2_rel) < threshold
    validation: Dict[str, Any] = {"errorL2Rel": _round(float(error_l2_rel), 5), "threshold": threshold, "valid": valid}
    if not valid:
        validation["reason"] = invalid_reason or f"Erreur {error_l2_rel:.1%} au-dessus du seuil de {threshold:.0%}"
    if is_reference:
        validation["isReference"] = True
    dofs = None
    if n is not None:
        dofs = (n - 1) ** 2 if algo == "algo1" else (n + 1) ** 2
    run: Dict[str, Any] = {
        "id": rid, "algo": algo, "variant": variant, "phase": phase,
        "params": {"n": n, "nt": nt, "dofs": dofs, "pinn": pinn},
        "repetitions": len(durations_s),
        "loopCount": int(loop_count),
        "durationS": stat(durations_s),
        "validation": validation,
        "energy": {k: v for k, v in (("codecarbon", codecarbon), ("jouleProfiler", joule)) if v},
        "timestamp": _now(),
    }
    if training_run_id:
        run["trainingRunId"] = training_run_id
    if notes:
        run["notes"] = notes
    data["runs"] = [r for r in data["runs"] if r["id"] != rid] + [run]
    data["meta"]["generatedAt"] = _now()
    save(path, data)
    return run


def merge(out_path: str, inputs: Sequence[str]) -> Dict[str, Any]:
    """Fusionne plusieurs results.json (un par coéquipier). Le dernier gagne en cas d'id identique."""
    base: Optional[Dict[str, Any]] = load(out_path) if os.path.exists(out_path) else None
    for p in inputs:
        d = load(p)
        if base is None:
            base = d
            continue
        ids = {r["id"] for r in d["runs"]}
        base["runs"] = [r for r in base["runs"] if r["id"] not in ids] + d["runs"]
    if base is None:
        raise ValueError("rien à fusionner")
    base["meta"]["generatedAt"] = _now()
    save(out_path, base)
    return base


def check(path: str) -> List[str]:
    """Vérifications légères (sans jsonschema). Renvoie la liste des problèmes."""
    d = load(path)
    issues: List[str] = []
    for key in ("schemaVersion", "meta", "problem", "protocol", "hardware", "algorithms", "runs"):
        if key not in d:
            issues.append(f"clé manquante : {key}")
    seen = set()
    for r in d.get("runs", []):
        rid = r.get("id", "?")
        if rid in seen:
            issues.append(f"{rid} : id dupliqué")
        seen.add(rid)
        if r.get("algo") not in ALGOS:
            issues.append(f"{rid} : algo invalide")
        if not r.get("energy"):
            issues.append(f"{rid} : aucune mesure d'énergie")
        v = r.get("validation", {})
        if v.get("valid") != (v.get("errorL2Rel", 1) < v.get("threshold", VALIDITY_THRESHOLD)):
            issues.append(f"{rid} : 'valid' incohérent avec errorL2Rel")
        for tool, m in r.get("energy", {}).items():
            if m["totalJ"]["median"] < 0:
                issues.append(f"{rid} : {tool} énergie nette négative (repos surestimé ?)")
    return issues


# --------------------------------------------------------------------------- #
# CodeCarbon : emissions.csv -> ToolMeasurement                               #
# --------------------------------------------------------------------------- #
# Colonnes utilisées (CodeCarbon >= 2) : duration (s), cpu_energy, gpu_energy,
# ram_energy, energy_consumed (kWh), cpu_power, gpu_power, ram_power (W),
# emissions (kg), country_iso_code. Une ligne = un tracker.stop().
def _read_cc_rows(csv_path: str, project_name: Optional[str], last: Optional[int]) -> List[Dict[str, str]]:
    with open(csv_path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if project_name:
        rows = [r for r in rows if r.get("project_name") == project_name]
    if last:
        rows = rows[-last:]
    if not rows:
        raise ValueError(f"{csv_path} : aucune ligne retenue")
    return rows


def _f(row: Dict[str, str], key: str) -> float:
    v = row.get(key, "")
    try:
        return float(v) if v not in ("", None) else 0.0
    except ValueError:
        return 0.0


def codecarbon_idle_power(csv_path: str, project_name: Optional[str] = None,
                          last: Optional[int] = None) -> Dict[str, float]:
    """Puissance au repos (W) par composante, à partir d'un tracker lancé machine inactive."""
    rows = _read_cc_rows(csv_path, project_name, last)
    dur = sum(_f(r, "duration") for r in rows)
    return {c: sum(_f(r, f"{c}_energy") for r in rows) * J_PER_KWH / dur for c in ("cpu", "ram", "gpu")}


def codecarbon_from_csv(csv_path: str, *, loop_count: int = 1, idle_power_w: Optional[Dict[str, float]] = None,
                        project_name: Optional[str] = None, last: Optional[int] = None,
                        carbon_intensity: Optional[float] = None) -> Tuple[Dict[str, Any], List[float]]:
    """Convertit emissions.csv (une ligne par répétition) en ToolMeasurement.

    loop_count : nombre d'exécutions bouclées dans chaque mesure ; tout est ramené à 1 exécution.
    idle_power_w : {'cpu': W, 'ram': W, 'gpu': W} soustrait (puissance × durée de la mesure).
    carbon_intensity : gCO2eq/kWh ; par défaut, déduit du CSV (emissions / energy_consumed).
    Renvoie (mesure, durées par exécution en s).
    """
    rows = _read_cc_rows(csv_path, project_name, last)
    idle = idle_power_w or {}
    net: Dict[str, List[float]] = {"cpu": [], "ram": [], "gpu": []}
    raw: Dict[str, List[float]] = {"cpu": [], "ram": [], "gpu": []}
    durs: List[float] = []
    ci_vals: List[float] = []
    for r in rows:
        d = _f(r, "duration")
        durs.append(d / loop_count)
        for c in net:
            e = _f(r, f"{c}_energy") * J_PER_KWH
            raw[c].append(e / loop_count)
            net[c].append((e - idle.get(c, 0.0) * d) / loop_count)
        if _f(r, "energy_consumed") > 0:
            ci_vals.append(_f(r, "emissions") * 1000 / _f(r, "energy_consumed"))  # kg/kWh -> g/kWh
    ci = carbon_intensity or (sorted(ci_vals)[len(ci_vals) // 2] if ci_vals else CARBON_INTENSITY_FRA)
    if not any(v for v in net["gpu"]) and not any(v for v in raw["gpu"]):
        net.pop("gpu"); raw.pop("gpu")
    m = tool_measurement("codecarbon", net, durations_s=durs, carbon_intensity=ci,
                         components_raw_j=raw, idle_power_w=idle_power_w, modeled=("ram",))
    return m, durs


# --------------------------------------------------------------------------- #
# Joule Profiler : JSON / CSV -> ToolMeasurement                              #
# --------------------------------------------------------------------------- #
# JSON (joule-profiler --output-format json -o f.json profile -- CMD) :
# {"command", "token_pattern", "exit_code",
#  "phases": [{"index", "start_token", "end_token", "timestamp", "duration_ms",
#              "metrics": [{"name": "PACKAGE-0", "value": 15104492, "unit": "µJ",
#                           "source": "RAPL (perf_event)"}, ...]}]}
# CSV (séparateur ';') : phase_id;phase_name;phase_duration_ms;metric_name;
#   metric_value;metric_unit;metric_source;start_token;end_token;...
_UNIT = {"nJ": 1e-9, "µJ": 1e-6, "uJ": 1e-6, "μJ": 1e-6, "mJ": 1e-3, "J": 1.0, "kJ": 1e3}
_RAPL = re.compile(r"^(PACKAGE|CORE|UNCORE|DRAM|PSYS)(?:-\d+)?$", re.I)


def _rapl_component(name: str) -> Optional[str]:
    m = _RAPL.match(name.strip())
    return m.group(1).lower() if m else None


def _select_phases(phases: List[Dict[str, Any]], phase: Optional[Tuple[str, str]]) -> List[Dict[str, Any]]:
    if phase is None:
        return phases
    sel = [p for p in phases if (p.get("start_token"), p.get("end_token")) == tuple(phase)]
    if not sel:
        raise ValueError(f"phase {phase} introuvable ; phases : {[(p.get('start_token'), p.get('end_token')) for p in phases]}")
    return sel


def _jp_energies(phases: List[Dict[str, Any]]) -> Tuple[Dict[str, float], float]:
    """Somme des domaines RAPL (J, tous sockets) et durée (s) sur les phases données."""
    e: Dict[str, float] = {}
    dur_ms = 0.0
    for p in phases:
        dur_ms += float(p.get("duration_ms", 0))
        for m in p.get("metrics", []):
            comp = _rapl_component(str(m.get("name", "")))
            unit = str(m.get("unit", ""))
            if comp and unit in _UNIT:
                e[comp] = e.get(comp, 0.0) + float(m["value"]) * _UNIT[unit]
    return e, dur_ms / 1000.0


def _jp_load(path: str) -> List[Dict[str, Any]]:
    """Charge un fichier Joule Profiler (JSON ou CSV) en liste de phases au format JSON."""
    if path.lower().endswith(".csv"):
        phases: Dict[str, Dict[str, Any]] = {}
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f, delimiter=";"):
                key = f"{r.get('iteration_id', '')}/{r['phase_id']}"
                p = phases.setdefault(key, {
                    "index": int(r["phase_id"]), "start_token": r.get("start_token"),
                    "end_token": r.get("end_token"), "duration_ms": float(r["phase_duration_ms"]), "metrics": []})
                p["metrics"].append({"name": r["metric_name"], "value": float(r["metric_value"]),
                                     "unit": r["metric_unit"], "source": r.get("metric_source", "")})
        return list(phases.values())
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    if d.get("exit_code", 0) != 0:
        print(f"attention : {path} exit_code={d.get('exit_code')}", file=sys.stderr)
    return d.get("phases", [])


def joule_idle_power(path: str, phase: Optional[Tuple[str, str]] = None) -> Dict[str, float]:
    """Puissance au repos (W) par domaine RAPL, à partir d'un profil de `sleep N`."""
    e, d = _jp_energies(_select_phases(_jp_load(path), phase))
    return {k: v / d for k, v in e.items()}


def joule_from_json(paths: Sequence[str], *, loop_count: int = 1, idle_power_w: Optional[Dict[str, float]] = None,
                    phase: Optional[Tuple[str, str]] = None,
                    carbon_intensity: float = CARBON_INTENSITY_FRA) -> Tuple[Dict[str, Any], List[float]]:
    """Convertit des sorties Joule Profiler (un fichier JSON ou CSV par répétition).

    phase : (start_token, end_token) pour ne garder qu'une phase, ex. ("__SOLVE_START__", "__SOLVE_END__").
            None = toutes les phases (programme entier).
    Total = package + dram (core/uncore sont dans package ; psys englobe tout).
    Renvoie (mesure, durées par exécution en s).
    """
    if isinstance(paths, str):
        paths = [paths]
    idle = idle_power_w or {}
    per_rep = []
    for p in paths:
        e, d = _jp_energies(_select_phases(_jp_load(p), phase))
        per_rep.append((e, d))
    comps = sorted({k for e, _ in per_rep for k in e})
    net = {k: [(e.get(k, 0.0) - idle.get(k, 0.0) * d) / loop_count for e, d in per_rep] for k in comps}
    raw = {k: [e.get(k, 0.0) / loop_count for e, _ in per_rep] for k in comps}
    durs = [d / loop_count for _, d in per_rep]
    if "package" not in net and "psys" in net:
        # Machine sans domaine PACKAGE : on se rabat sur PSYS comme total.
        net["package"], raw["package"] = net.pop("psys"), raw.pop("psys")
    m = tool_measurement("jouleProfiler", net, durations_s=durs, carbon_intensity=carbon_intensity,
                         components_raw_j=raw, idle_power_w=idle_power_w)
    return m, durs


# --------------------------------------------------------------------------- #
# fields.json : instantanés de u(x, y, t)                                     #
# --------------------------------------------------------------------------- #
def _to_rows(grid: Any, indexing: str) -> List[List[float]]:
    """Renvoie rows[j][i] = u(x_i, y_j). indexing='ij' : grid[i][j] = u(x_i, y_j) (numpy meshgrid ij)."""
    g = grid.tolist() if hasattr(grid, "tolist") else [list(r) for r in grid]
    if indexing == "ij":
        g = [list(col) for col in zip(*g)]
    elif indexing != "xy":
        raise ValueError("indexing doit valoir 'ij' ou 'xy'")
    return g


def _resample(rows: List[List[float]], size: int) -> List[float]:
    """Interpolation bilinéaire d'une grille régulière (bords inclus) vers size x size, aplatie."""
    ny, nx = len(rows), len(rows[0])
    out: List[float] = []
    for j in range(size):
        Y = j / (size - 1) * (ny - 1)
        j0 = min(int(Y), ny - 2); fy = Y - j0
        for i in range(size):
            X = i / (size - 1) * (nx - 1)
            i0 = min(int(X), nx - 2); fx = X - i0
            v = ((1 - fx) * (1 - fy) * rows[j0][i0] + fx * (1 - fy) * rows[j0][i0 + 1]
                 + (1 - fx) * fy * rows[j0 + 1][i0] + fx * fy * rows[j0 + 1][i0 + 1])
            out.append(0.0 if abs(v) < 5e-5 else round(v, 4))
    return out


def write_fields(path: str, series_id: str, frames: Sequence[Tuple[float, Any]], *, algo: str, variant: str,
                 label: str, run_id: Optional[str] = None, role: str = "run", size: int = 65,
                 indexing: str = "ij", error_l2_rel: Optional[float] = None) -> Dict[str, Any]:
    """Ajoute/remplace une série d'instantanés dans fields.json.

    frames : [(t, grille 2D), ...] ; grille (n+1)x(n+1) sur [0,1]^2 bords inclus, liste ou numpy.
    indexing : 'ij' si grille[i][j] = u(x_i, y_j) (défaut, comme u_ctrl_n128.npy si construit
               avec meshgrid(..., indexing='ij')), 'xy' si grille[j][i].
    size : points par côté dans le fichier (65 recommandé, 33 pour n=32 natif).
    """
    data = load(path) if os.path.exists(path) else {"schemaVersion": SCHEMA_VERSION, "series": []}
    out_frames = []
    for t, grid in frames:
        rows = _to_rows(grid, indexing)
        # 0 plutôt que 0.0 : même nombre côté JS, ~15 % de fichier en moins (bords, hors tumeur).
        flat = [0 if v == 0 else v for v in _resample(rows, size)]
        out_frames.append({"t": float(t), "max": round(max(flat), 4), "data": flat})
    s: Dict[str, Any] = {"id": series_id, "algo": algo, "variant": variant, "label": label,
                         "role": role, "size": size, "frames": out_frames}
    if run_id:
        s["runId"] = run_id
    if error_l2_rel is not None:
        s["errorL2Rel"] = _round(error_l2_rel, 5)
    data["series"] = [x for x in data["series"] if x["id"] != series_id] + [s]
    save(path, data, indent=None)
    return s


# --------------------------------------------------------------------------- #
# training.json : courbes d'entraînement PINN                                 #
# --------------------------------------------------------------------------- #
def write_training_curve(path: str, run_id: str, points: Sequence[Dict[str, float]], *, variant: str,
                         label: str, energy_tool: str = "jouleProfiler") -> Dict[str, Any]:
    """points : [{"iter", "loss", "timeS", "energyJ" (cumulée, nette), "errorL2Rel"?}, ...]."""
    data = load(path) if os.path.exists(path) else {"schemaVersion": SCHEMA_VERSION, "curves": []}
    pts = []
    for p in points:
        q = {"iter": int(p["iter"]), "loss": _round(float(p["loss"]), 5),
             "timeS": _round(float(p["timeS"]), 5), "energyJ": _round(float(p["energyJ"]), 5)}
        if p.get("errorL2Rel") is not None:
            q["errorL2Rel"] = _round(float(p["errorL2Rel"]), 5)
        pts.append(q)
    c = {"runId": run_id, "variant": variant, "label": label, "energyTool": energy_tool, "points": pts}
    data["curves"] = [x for x in data["curves"] if x["runId"] != run_id] + [c]
    save(path, data, indent=None)
    return c


# --------------------------------------------------------------------------- #
# CLI                                                                         #
# --------------------------------------------------------------------------- #
def _main(argv: Sequence[str]) -> int:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("merge", help="fusionner des results.json"); m.add_argument("out"); m.add_argument("inputs", nargs="+")
    c = sub.add_parser("check", help="vérifier un results.json"); c.add_argument("path")
    cc = sub.add_parser("codecarbon", help="afficher la conversion d'un emissions.csv")
    cc.add_argument("csv"); cc.add_argument("--loop", type=int, default=1); cc.add_argument("--idle")
    cc.add_argument("--last", type=int)
    jp = sub.add_parser("joule", help="afficher la conversion de sorties Joule Profiler")
    jp.add_argument("files", nargs="+"); jp.add_argument("--loop", type=int, default=1); jp.add_argument("--idle")
    a = ap.parse_args(argv)
    if a.cmd == "merge":
        d = merge(a.out, a.inputs); print(f"{a.out} : {len(d['runs'])} runs")
    elif a.cmd == "check":
        issues = check(a.path)
        print("\n".join(issues) if issues else "OK")
        return 1 if issues else 0
    elif a.cmd == "codecarbon":
        idle = codecarbon_idle_power(a.idle) if a.idle else None
        meas, durs = codecarbon_from_csv(a.csv, loop_count=a.loop, idle_power_w=idle, last=a.last)
        print(json.dumps({"durationsS": durs, "codecarbon": meas}, indent=2, ensure_ascii=False))
    elif a.cmd == "joule":
        idle = joule_idle_power(a.idle) if a.idle else None
        meas, durs = joule_from_json(a.files, loop_count=a.loop, idle_power_w=idle)
        print(json.dumps({"durationsS": durs, "jouleProfiler": meas}, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(_main(sys.argv[1:]))
