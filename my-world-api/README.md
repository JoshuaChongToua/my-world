# My World API

Backend FastAPI + SQLAlchemy + MySQL 8.4 conteneurisé avec Docker Compose.

## Architecture

```text
my-world-api/
├── docker-compose.yml        # Orchestration (MySQL, Adminer, API)
├── Dockerfile                # Image Python 3.13-slim pour l'API
├── requirements.txt          # Dépendances Python
├── .env / .env.example       # Variables d'environnement
├── app/
│   ├── main.py               # Point d'entrée FastAPI (lifespan, CORS, routers)
│   ├── core/                 # Config globale (.env) et connexion base de données
│   │   ├── config.py
│   │   └── database.py
│   ├── models/               # Modèles ORM SQLAlchemy (tables MySQL)
│   │   └── world.py
│   ├── schemas/              # Schémas Pydantic (validation I/O)
│   │   └── world.py
│   ├── repositories/         # Requêtes SQLAlchemy isolées
│   │   └── world_repository.py
│   ├── services/             # Logique métier
│   │   └── world_service.py
│   └── api/                  # Couche HTTP (routers et endpoints)
│       ├── router.py
│       └── routes/
│           ├── health.py
│           └── worlds.py
└── tests/                    # Tests automatisés (pytest)
```

## Démarrage rapide

```powershell
docker compose up -d --build
```

- **API** : http://localhost:8000
- **Swagger UI** : http://localhost:8000/docs
- **Adminer** : http://localhost:8080 (`db` / `root` / `root` / `my_world`)

## Commandes utiles

```powershell
# Voir les logs de l'API en direct
docker compose logs -f api

# Arrêter les conteneurs
docker compose down
```
