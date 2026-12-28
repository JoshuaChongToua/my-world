"""
Script idempotent de création / mise à jour du compte administrateur.

Usage :
    docker compose exec api python scripts/seed_admin.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password, verify_password
from app.repositories.user_repository import UserRepository


def seed_admin() -> int:
    username = settings.admin_username.strip()
    password = settings.admin_password

    if not username:
        print("Erreur : ADMIN_USERNAME est vide.", file=sys.stderr)
        return 1
    if not password:
        print("Erreur : ADMIN_PASSWORD doit être défini.", file=sys.stderr)
        return 1
    if len(password) < 8:
        if settings.app_env != "development":
            print(
                "Erreur : ADMIN_PASSWORD doit contenir au moins 8 caractères hors développement.",
                file=sys.stderr,
            )
            return 1
        print(
            "Attention : ADMIN_PASSWORD court (< 8 caractères) — accepté uniquement en développement."
        )

    db = SessionLocal()
    try:
        repo = UserRepository(db)
        existing = repo.get_by_username(username)

        if existing:
            changed = False
            if not verify_password(password, existing.password_hash):
                existing.password_hash = hash_password(password)
                changed = True
            if not existing.is_admin:
                existing.is_admin = True
                changed = True
            if not existing.is_active:
                existing.is_active = True
                changed = True

            if changed:
                repo.save(existing)
                print(f"Compte admin '{username}' mis à jour (id={existing.id}).")
            else:
                print(f"Compte admin '{username}' déjà à jour (id={existing.id}).")
            return 0

        user = repo.create(
            username=username,
            password_hash=hash_password(password),
            is_active=True,
            is_admin=True,
        )
        print(f"Compte admin '{user.username}' créé (id={user.id}).")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(seed_admin())
