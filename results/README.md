Vraies mesures lues par le front. Ce dossier est servi sous `/data/` par le service `front` de `docker-compose.yml` : rafraîchir la page suffit, sans rebuild (voir `src/front/docs/DATA_CONTRACT.md`).

Pour les régénérer (environ 30 min) :

```bash
cd src/algos && uv run python export_front.py
```

Le script écrit `results.json`, `fields.json`, `training.json` et `equivalents.json`. Sans `results.json`, le site affiche les données fictives embarquées.
