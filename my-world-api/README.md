# My World API

Backend FastAPI + SQLAlchemy + MySQL 8.4 conteneurisé avec Docker Compose.

## Architecture

```text
my-world-api/
├── docker-compose.yml        # Orchestration (MySQL, Adminer, API)
├── Dockerfile                # Image Python 3.13-slim pour l'API
├── requirements.txt          # Dépendances Python
├── alembic.ini               # Configuration Alembic
├── alembic/                  # Migrations SQLAlchemy (env.py + versions/)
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
│   ├── repositories/         # BaseRepository générique + requêtes SQLAlchemy isolées
│   │   ├── base_repository.py
│   │   └── world_repository.py
│   ├── services/             # Logique métier
│   │   └── world_service.py
│   └── api/                  # Couche HTTP (routers et endpoints)
│       ├── router.py
│       └── routes/
│           ├── health.py
│           └── worlds.py
├── scripts/                  # Outils CLI (générateur de ressources)
│   └── new_resource.py
└── tests/                    # Tests automatisés (pytest)
```

## Générer une nouvelle ressource (table + CRUD complet)

Le script `scripts/new_resource.py` crée automatiquement le modèle, les schémas Pydantic, le repository (héritant de `BaseRepository`), le service, les routes CRUD et les branche dans `app/models/__init__.py` et `app/api/router.py` :

```powershell
# Avec les champs par défaut (name, description?)
python scripts/new_resource.py character

# Avec des champs personnalisés (types : str, str:N, text, int, float, bool, fk:table ; suffixe ? = optionnel)
python scripts/new_resource.py character name:str:120 role:str bio:text? world_id:fk:worlds

# Clé étrangère optionnelle (ondelete=SET NULL) + filtre GET /characters?world_id=1 généré automatiquement
python scripts/new_resource.py character name:str:120 world_id:fk:worlds?

# Avec un pluriel personnalisé
python scripts/new_resource.py category --plural categories name:str

# Aperçu sans rien modifier
python scripts/new_resource.py item title:str price:float --dry-run
```

## Démarrage rapide

```powershell
docker compose up -d --build
```

- **API** : http://localhost:8000
- **Swagger UI** : http://localhost:8000/docs
- **Adminer** : http://localhost:8080 (`db` / `root` / `root` / `my_world`)

## Migrations de base de données (Alembic)

Après toute modification dans `app/models/` (ajout de table, ajout/suppression/modification de colonne) :

```powershell
# 1. Générer automatiquement le fichier de migration
docker compose exec api alembic revision --autogenerate -m "description_changement"

# 2. Appliquer la migration sur MySQL
docker compose exec api alembic upgrade head

# Utiles :
docker compose exec api alembic current      # Version actuelle en BDD
docker compose exec api alembic history      # Historique des migrations
docker compose exec api alembic downgrade -1 # Annuler la dernière migration
docker compose exec api alembic check        # Vérifier si la BDD est synchro avec les modèles
```

## Commandes utiles

```powershell
# Voir les logs de l'API en direct
docker compose logs -f api

# Arrêter les conteneurs
docker compose down
```
