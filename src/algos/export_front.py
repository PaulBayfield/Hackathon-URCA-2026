"""Lance tous les algorithmes, mesure leur énergie et écrit les fichiers lus par le front.

Pour chaque cas, un processus `fisher_kpp.benchmark.front_worker` est lancé sous Joule Profiler (RAPL)
et mesuré en même temps par CodeCarbon : les deux outils voient exactement les mêmes exécutions.
La puissance au repos est mesurée au début et à la fin, puis soustraite (énergie nette).

Sorties (contrat : src/front/docs/DATA_CONTRACT.md), dans --out-dir (défaut : results/ à la racine,
monté sous /data/ par docker compose) :
    results.json      runs, protocole, machine
    fields.json       cartes u(x, y, t) : référence, quelques runs, PINN
    training.json     courbes d'entraînement du PINN (perte, énergie cumulée)
    equivalents.json  repris du front (équivalences sourcées)

Les mesures brutes de chaque cas sont gardées dans --raw-dir : relancer le script reprend là où il
s'était arrêté (--force pour tout refaire).

Lancement, depuis src/algos :
    uv run python export_front.py                       # tout (9 configurations, ~30 min)
    uv run python export_front.py --mode pairs --reps 3 # plus court
"""
import fisher_kpp  # noqa: F401  en premier : limite de threads avant numpy et torch

import argparse
import json
import math
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from scipy.interpolate import RegularGridInterpolator

from fisher_kpp import NUM_THREADS
from fisher_kpp.params import AMP, D, RHO, SEED, SIGMA, T

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src" / "front" / "integration"))
import export_results as er  # noqa: E402

J_PER_KWH = 3.6e6
GRIDS = (32, 64, 128)
STEPS = (100, 200, 400)
PAIRS = ((32, 100), (64, 200), (128, 400))
REFERENCE = ("fd-lu", 128, 400)
GRID_CASES = {  # cas CLI -> (algo, variante) du front
    "fd-naive": ("algo1", "naive"), "fd-lu": ("algo1", "lu"),
    "p1-consistent": ("algo2", "consistent"), "p1-lumped": ("algo2", "lumped"),
}
PINN_VARIANT = {"petit": "small", "grand": "large"}
SNAPSHOTS = [k * 0.5 for k in range(9)]  # t = 0, 0.5, ..., 4


# --------------------------------------------------------------------------- #
# Lancement d'un cas                                                          #
# --------------------------------------------------------------------------- #
def joule_bin(args):
    if args.no_joule:
        return None
    return shutil.which(args.joule_bin) or (
        str(Path.home() / ".cargo/bin/joule-profiler") if (Path.home() / ".cargo/bin/joule-profiler").exists() else None
    )


def run_case(args, key, case, params, *, loop=0, reps=None, no_warmup=False, save_output=False,
             pinn_extras=False, idle_seconds=None):
    """Lance un cas (ou le repos) et renvoie ses mesures brutes ; réutilise le cache sauf --force."""
    raw = args.raw_dir / key
    summary = raw / "summary.json"
    if summary.exists() and not args.force:
        print(f"  [cache] {key}", flush=True)
        return json.loads(summary.read_text())
    raw.mkdir(parents=True, exist_ok=True)

    reps = reps or args.reps
    worker = [sys.executable, "-m", "fisher_kpp.benchmark.front_worker", case, "--params", json.dumps(params),
              "--reps", str(reps), "--loop", str(loop), "--target-s", str(args.target_s),
              "--codecarbon", "--out", str(raw / "worker.json")]
    if no_warmup:
        worker.append("--no-warmup")
    if idle_seconds:
        worker += ["--idle-seconds", str(idle_seconds)]
    if save_output:
        worker += ["--save-output", str(raw / "u_T.npy")]
    if pinn_extras:
        worker += ["--pinn-extras", str(raw / "pinn.npz")]

    jb = joule_bin(args)
    cmd = worker if jb is None else [
        jb, "--output-format", "json", "-o", str(raw / "joule.json"),
        "profile", "--token-pattern", "__[A-Z0-9_]+__", "--stdout-file", str(raw / "stdout.txt"), "--", *worker,
    ]
    t0 = time.perf_counter()
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=Path(__file__).parent)
    if proc.returncode != 0 or not (raw / "worker.json").exists():
        raise RuntimeError(f"{key} a échoué (code {proc.returncode}) :\n{proc.stdout[-1500:]}\n{proc.stderr[-3000:]}")

    out = json.loads((raw / "worker.json").read_text())
    out["joule"] = None
    if jb is not None:
        report = json.loads((raw / "joule.json").read_text())
        out["jouleVersion"] = args.joule_version
        out["joule"] = []
        for k in range(reps):
            phase = next(p for p in report["phases"] if p.get("start_token") == f"__S{k}__"
                         and p.get("end_token") == f"__E{k}__")
            energy, _ = er._jp_energies([phase])
            out["joule"].append({"durationMs": phase["duration_ms"], "energyJ": energy,
                                 "metrics": [m["name"] for m in phase["metrics"]]})
    out["wallS"] = time.perf_counter() - t0
    summary.write_text(json.dumps(out))
    return out


# --------------------------------------------------------------------------- #
# Énergie nette -> ToolMeasurement                                            #
# --------------------------------------------------------------------------- #
def idle_power(idle_runs):
    """Puissance au repos par outil et par composante (médiane des fenêtres de repos)."""
    cc = {c: [] for c in ("cpu", "ram", "gpu")}
    jp = {}
    for run in idle_runs:
        for row in run["codecarbon"]:
            for c in cc:
                cc[c].append(row[f"{c}_energy"] * J_PER_KWH / row["duration"])
        for k, rep in enumerate(run["joule"] or []):
            for comp, e in rep["energyJ"].items():
                jp.setdefault(comp, []).append(e / run["durationsS"][k])
    return ({c: statistics.median(v) for c, v in cc.items() if v},
            {c: statistics.median(v) for c, v in jp.items()})


def measurements(m, idle_cc, idle_jp, intensity):
    """Mesures brutes d'un cas -> (codecarbon, jouleProfiler, durées par exécution)."""
    loop = m["loop"]
    durs = [d / loop for d in m["durationsS"]]

    net, raw = {"cpu": [], "ram": [], "gpu": []}, {"cpu": [], "ram": [], "gpu": []}
    for row in m["codecarbon"]:
        for c in net:
            e = row[f"{c}_energy"] * J_PER_KWH
            raw[c].append(e / loop)
            net[c].append((e - idle_cc.get(c, 0.0) * row["duration"]) / loop)
    if not any(raw["gpu"]):
        net.pop("gpu"), raw.pop("gpu")
    cc = er.tool_measurement("codecarbon", net, durations_s=durs, carbon_intensity=intensity,
                             components_raw_j=raw, idle_power_w=idle_cc, modeled=("ram",))

    jp = None
    if m.get("joule"):
        comps = sorted({c for rep in m["joule"] for c in rep["energyJ"]})
        jnet = {c: [] for c in comps}
        jraw = {c: [] for c in comps}
        for k, rep in enumerate(m["joule"]):
            d = m["durationsS"][k]
            for c in comps:
                e = rep["energyJ"].get(c, 0.0)
                jraw[c].append(e / loop)
                jnet[c].append((e - idle_jp.get(c, 0.0) * d) / loop)
        jp = er.tool_measurement("jouleProfiler", jnet, durations_s=durs, carbon_intensity=intensity,
                                 components_raw_j=jraw, idle_power_w=idle_jp)
    return cc, jp, durs


# --------------------------------------------------------------------------- #
# Justesse et champs                                                          #
# --------------------------------------------------------------------------- #
def to_control(u):
    """Grille (n+1)x(n+1) bords inclus, u[i, j] = u(x_i, y_j) -> 129 x 129 (interpolation bilinéaire)."""
    u = np.asarray(u, dtype=float)
    if u.shape == (129, 129):
        return u
    s = np.linspace(0, 1, u.shape[0])
    X, Y = np.meshgrid(np.linspace(0, 1, 129), np.linspace(0, 1, 129), indexing="ij")
    return RegularGridInterpolator((s, s), u)(np.stack([X, Y], axis=-1))


def rel_l2(u, u_ref):
    return float(np.linalg.norm(to_control(u) - u_ref) / np.linalg.norm(u_ref))


def grid_snapshots(case, n, nt, times):
    """u(x, y, t) aux instants demandés, avec le même pas de temps dt = T / nt (on règle T du module)."""
    from fisher_kpp import finite_differences as fd, finite_elements as fe

    frames = []
    for t in times:
        steps = round(nt * t / T)
        if steps == 0:
            c = np.linspace(0, 1, n + 1)
            X, Y = np.meshgrid(c, c, indexing="ij")
            u = AMP * np.exp(-((X - 0.5) ** 2 + (Y - 0.5) ** 2) / (2 * SIGMA**2))
            u[[0, -1], :] = 0
            u[:, [0, -1]] = 0
        elif case.startswith("fd-"):
            fd.T = t
            try:
                u = fd.solve(n, steps, case.removeprefix("fd-"))
            finally:
                fd.T = T
        else:
            fe.T = t
            try:
                u = fe.resoudre(n, steps, lumpee=case == "p1-lumped")
            finally:
                fe.T = T
        frames.append((t, u))
    return frames


def sanity(u_ref):
    """Contrôle du problème : max de u, rayon de la zone u > 0,5, max de u le long du bord intérieur."""
    h = 1 / (u_ref.shape[0] - 1)
    ring = np.concatenate([u_ref[1, :], u_ref[-2, :], u_ref[:, 1], u_ref[:, -2]])
    return {"maxU": round(float(u_ref.max()), 4),
            "radius": round(math.sqrt((u_ref > 0.5).sum() * h * h / math.pi), 4),
            "boundaryMaxU": round(float(ring.max()), 4)}


# --------------------------------------------------------------------------- #
# Programme principal                                                         #
# --------------------------------------------------------------------------- #
def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out-dir", type=Path, default=ROOT / "results")
    p.add_argument("--raw-dir", type=Path, default=Path(__file__).parent / "results" / "front-raw")
    p.add_argument("--mode", choices=["full", "pairs"], default="full", help="9 combinaisons ou 3 couples")
    p.add_argument("--reps", type=int, default=5)
    p.add_argument("--target-s", type=float, default=2.0, help="durée visée d'une répétition (boucle)")
    p.add_argument("--idle-seconds", type=float, default=10.0)
    p.add_argument("--pinn-runs", nargs="*", default=["petit:30", "petit:200", "grand:200"],
                   help="entraînements PINN, config:itérations (30 : réseau volontairement sous-entraîné)")
    p.add_argument("--pinn-collocation", type=int, default=2000)
    p.add_argument("--pinn-reps", type=int, default=3, help="répétitions de l'entraînement (long)")
    p.add_argument("--cases", nargs="*", default=list(GRID_CASES), choices=list(GRID_CASES))
    p.add_argument("--no-joule", action="store_true")
    p.add_argument("--joule-bin", default="joule-profiler")
    p.add_argument("--force", action="store_true", help="ignore le cache des mesures brutes")
    args = p.parse_args(argv)
    args.raw_dir.mkdir(parents=True, exist_ok=True)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    jb = joule_bin(args)
    args.joule_version = None
    if jb:
        v = subprocess.run([jb, "--version"], capture_output=True, text=True).stdout.split()
        args.joule_version = v[-1] if v else None
    return args


def pinn_params(config, epochs, n_collocation):
    from fisher_kpp.pinn.extras import network_info

    info = network_info(config)
    return {"hiddenLayers": info["hiddenLayers"], "activation": info["activation"],
            "parameters": info["parameters"], "iterations": epochs,
            "optimizer": "Gradient naturel (ENG, ScimBa)", "learningRate": info["learningRate"],
            "collocationPoints": n_collocation, "inferencePoints": 129 * 129}


def main(argv=None):
    args = parse_args(argv)
    configs = PAIRS if args.mode == "pairs" else [(n, nt) for n in GRIDS for nt in STEPS]
    t_start = time.perf_counter()

    # 1. Repos (début)
    print("[repos] début", flush=True)
    idle_runs = [run_case(args, "idle-start", "idle", {}, loop=1, reps=3, idle_seconds=args.idle_seconds)]

    # 2. Algos 1 et 2
    grid_runs = {}
    for case in args.cases:
        for n, nt in configs:
            key = f"{case}-n{n}-nt{nt}"
            print(f"[mesure] {key}", flush=True)
            grid_runs[(case, n, nt)] = run_case(args, key, case, {"n": n, "nt": nt}, save_output=True)
            print(f"         boucle x{grid_runs[(case, n, nt)]['loop']}, "
                  f"{statistics.median(grid_runs[(case, n, nt)]['durationsS']):.2f} s/répétition", flush=True)
    if REFERENCE not in grid_runs:
        grid_runs[REFERENCE] = run_case(args, "fd-lu-n128-nt400", "fd-lu", {"n": 128, "nt": 400}, save_output=True)

    # 3. PINN : entraînement (réseau neuf à chaque répétition) puis évaluation sur 129 x 129 points
    pinn_runs = {}
    for spec in args.pinn_runs:
        config, epochs = spec.split(":")[0], int(spec.split(":")[1])
        p = {"config": config, "epochs": epochs, "n_collocation": args.pinn_collocation}
        key = f"pinn-{config}-it{epochs}"
        print(f"[mesure] {key}-train", flush=True)
        train = run_case(args, f"{key}-train", "pinn-train", p, loop=1, reps=args.pinn_reps,
                         no_warmup=True, save_output=True, pinn_extras=True)
        print(f"[mesure] {key}-eval", flush=True)
        infer = run_case(args, f"{key}-eval", "pinn-eval", p, save_output=True)
        pinn_runs[(config, epochs)] = (train, infer)

    # 4. Repos (fin)
    print("[repos] fin", flush=True)
    idle_runs.append(run_case(args, "idle-end", "idle", {}, loop=1, reps=3, idle_seconds=args.idle_seconds))
    idle_cc, idle_jp = idle_power(idle_runs)
    print(f"[repos] CodeCarbon {idle_cc}  Joule {idle_jp}", flush=True)

    # 5. Export
    ref_m = grid_runs[REFERENCE]
    u_ref = np.load(args.raw_dir / "fd-lu-n128-nt400" / "u_T.npy")
    cc0 = ref_m["codecarbon"][0]
    intensity = cc0["emissions"] * 1000 / cc0["energy_consumed"]  # g/kWh, pays fixé (offline)

    out = args.out_dir / "results.json"
    rapl = sorted({name for m in grid_runs.values() for rep in (m.get("joule") or []) for name in rep["metrics"]})
    data = er.init_results(str(out), config_mode=args.mode, carbon_intensity=round(intensity, 2),
                           codecarbon_version=cc0["codecarbon_version"], joule_version=args.joule_version,
                           rapl_domains=rapl, rapl_backend="perf", sanity=sanity(u_ref), overwrite=True)
    data["protocol"]["repetitions"] = args.reps
    data["protocol"]["codecarbon"]["carbonIntensitySource"] = (
        f"CodeCarbon {cc0['codecarbon_version']}, mode offline, pays {cc0['country_iso_code']}")
    data["protocol"]["grids"] = sorted({n for n, _ in configs})
    data["protocol"]["timeSteps"] = sorted({nt for _, nt in configs})
    data["hardware"]["cpuModel"] = cc0["cpu_model"] or data["hardware"]["cpuModel"]
    data["meta"]["generator"] = "src/algos/export_front.py"
    data["meta"]["notes"] = (
        f"Mesures réelles sur {data['hardware']['cpuModel']}, {NUM_THREADS} threads, "
        f"{args.reps} répétitions (PINN : {args.pinn_reps}). CodeCarbon et Joule Profiler mesurent les mêmes "
        "exécutions (même processus). Repos soustrait : CodeCarbon "
        + ", ".join(f"{k} {v:.1f} W" for k, v in idle_cc.items())
        + "; Joule Profiler " + ", ".join(f"{k} {v:.1f} W" for k, v in idle_jp.items())
        + ". Portable de développement non isolé : les autres programmes ajoutent du bruit.")
    for a in data["algorithms"]:
        if a["id"] == "algo3":
            a["variants"] = []
            for config in dict.fromkeys(s.split(":")[0] for s in args.pinn_runs):
                info = pinn_params(config, 0, 0)
                layers = info["hiddenLayers"]
                a["variants"].append({
                    "id": PINN_VARIANT[config], "label": f"Réseau {len(layers)}×{layers[0]}",
                    "role": "size", "description": f"{info['parameters']} paramètres"})
    er.save(str(out), data)

    for (case, n, nt), m in sorted(grid_runs.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2])):
        algo, variant = GRID_CASES[case]
        cc, jp, durs = measurements(m, idle_cc, idle_jp, intensity)
        u = np.load(args.raw_dir / f"{case}-n{n}-nt{nt}" / "u_T.npy")
        is_ref = (case, n, nt) == REFERENCE
        er.add_run(str(out), algo=algo, variant=variant, n=n, nt=nt, loop_count=m["loop"], durations_s=durs,
                   error_l2_rel=0.0 if is_ref else rel_l2(u, u_ref), codecarbon=cc, joule=jp, is_reference=is_ref)

    fields = args.out_dir / "fields.json"
    training = args.out_dir / "training.json"
    for f in (fields, training):
        f.unlink(missing_ok=True)

    for (config, epochs), (train, infer) in pinn_runs.items():
        variant = PINN_VARIANT[config]
        pinn = pinn_params(config, epochs, args.pinn_collocation)
        u = np.load(args.raw_dir / f"pinn-{config}-it{epochs}-eval" / "u_T.npy")
        err = rel_l2(u, u_ref)
        train_id = er.make_run_id("algo3", variant, "train", iterations=epochs)
        reason = f"PINN : erreur {err:.1%} au-dessus du seuil de 5 % après {epochs} itérations"
        for phase, m in (("train", train), ("infer", infer)):
            cc, jp, durs = measurements(m, idle_cc, idle_jp, intensity)
            er.add_run(str(out), algo="algo3", variant=variant, phase=phase, pinn=pinn, loop_count=m["loop"],
                       durations_s=durs, error_l2_rel=err, codecarbon=cc, joule=jp, invalid_reason=reason,
                       training_run_id=train_id if phase == "infer" else None)

        extras = np.load(args.raw_dir / f"pinn-{config}-it{epochs}-train" / "pinn.npz")
        layers = pinn["hiddenLayers"]
        label = f"PINN {len(layers)}×{layers[0]}"
        er.write_fields(str(fields), f"algo3-{variant}-infer-it{epochs}",
                        list(zip(extras["times"].tolist(), extras["fields"])), algo="algo3", variant=variant,
                        label=f"{label}, {epochs} itérations (évaluation)",
                        run_id=er.make_run_id("algo3", variant, "infer", iterations=epochs), error_l2_rel=err)
        # Énergie cumulée de l'entraînement : profil RAPL échantillonné pendant la dernière répétition,
        # moins le repos (Joule Profiler / RAPL package).
        idle_w = idle_jp.get("package", 0.0)
        e_net = extras["curve_energy_j"] - idle_w * extras["curve_time_s"]
        points = [{"iter": int(i), "loss": float(lv), "timeS": float(ts), "energyJ": max(float(ej), 0.0)}
                  for i, lv, ts, ej in zip(extras["curve_iter"], extras["curve_loss"], extras["curve_time_s"], e_net)]
        er.write_training_curve(str(training), train_id, points, variant=variant,
                                label=f"{label}, {epochs} itérations", energy_tool="jouleProfiler")

    # Champs : référence complète, puis quelques runs à t = 2 et t = 4
    er.write_fields(str(fields), "reference", grid_snapshots("fd-lu", 128, 400, SNAPSHOTS), algo="algo1",
                    variant="lu", label="Référence : différences finies n = 128, nt = 400",
                    run_id="algo1-lu-n128-nt400", role="reference", size=65, error_l2_rel=0.0)
    labels = {"fd-lu": "Différences finies", "fd-naive": "Différences finies (naïf)",
              "p1-consistent": "Éléments finis P1 (masse consistante)", "p1-lumped": "Éléments finis P1 (masse lumpée)"}
    for case, n, nt in [(c, n, nt) for c in ("fd-lu", "p1-consistent", "p1-lumped") for n, nt in PAIRS]:
        if (case, n, nt) not in grid_runs or (case, n, nt) == REFERENCE:
            continue
        algo, variant = GRID_CASES[case]
        rid = er.make_run_id(algo, variant, n=n, nt=nt)
        u = np.load(args.raw_dir / f"{case}-n{n}-nt{nt}" / "u_T.npy")
        times = SNAPSHOTS if (case == "fd-lu" and n == 32) else [2.0, 4.0]
        er.write_fields(str(fields), rid, grid_snapshots(case, n, nt, times), algo=algo, variant=variant,
                        label=f"{labels[case]} n = {n}, nt = {nt}", run_id=rid,
                        size=33 if n == 32 else 65, error_l2_rel=rel_l2(u, u_ref))

    eq = ROOT / "src" / "front" / "public" / "data" / "equivalents.json"
    if eq.exists():
        shutil.copy(eq, args.out_dir / "equivalents.json")

    issues = er.check(str(out))
    print("[export] " + ("OK" if not issues else "problèmes :\n  " + "\n  ".join(issues)))
    print(f"[export] {len(er.load(str(out))['runs'])} runs -> {args.out_dir} "
          f"({(time.perf_counter() - t_start) / 60:.1f} min)")


if __name__ == "__main__":
    main()
