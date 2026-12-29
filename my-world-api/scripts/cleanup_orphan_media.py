"""
Script de nettoyage des fichiers médias orphelins (non référencés en BDD).

Exécution sécurisée en mode aperçu par défaut (--dry-run) :
    docker compose exec api python scripts/cleanup_orphan_media.py

Suppression effective :
    docker compose exec api python scripts/cleanup_orphan_media.py --apply

Suppression immédiate sans délai de grâce (ex. nettoyage manuel) + dossiers vides :
    docker compose exec api python scripts/cleanup_orphan_media.py --apply --min-age 0 --prune-empty-dirs
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.fragment import Fragment
from app.models.world import World
from app.services.media_storage import find_orphan_media_files


def prune_empty_orphan_dirs(base_dir: Path, active_world_slugs: set[str], apply: bool) -> int:
    """Removes empty directories whose parent world slug no longer exists in DB."""
    removed = 0
    root = base_dir.resolve()
    if not root.is_dir():
        return 0

    # Walk deepest directories first
    dirs = sorted(
        (p for p in root.rglob("*") if p.is_dir()),
        key=lambda p: len(p.parts),
        reverse=True,
    )
    for d in dirs:
        try:
            rel = d.resolve().relative_to(root)
        except ValueError:
            continue
        if not rel.parts:
            continue
        top_world_slug = rel.parts[0]
        if top_world_slug in active_world_slugs:
            continue
        if any(d.iterdir()):
            continue
        if apply:
            try:
                d.rmdir()
                removed += 1
                print(f"[DOSSIER SUPPRIMÉ] {rel.as_posix()}")
            except OSError as exc:
                print(f"[ERREUR] Impossible de supprimer {rel.as_posix()} : {exc}", file=sys.stderr)
        else:
            removed += 1
            print(f"[DRY-RUN DOSSIER] {rel.as_posix()}")
    return removed


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Détecte et supprime les fichiers médias orphelins dans BASE_MEDIA_DIR."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Effectue réellement les suppressions (sans ce flag, mode dry-run uniquement).",
    )
    parser.add_argument(
        "--min-age",
        type=int,
        default=300,
        help="Âge minimal en secondes avant suppression (défaut : 300s pour protéger les uploads en cours).",
    )
    parser.add_argument(
        "--prune-empty-dirs",
        action="store_true",
        help="Supprime aussi les dossiers vides de worlds supprimés.",
    )
    args = parser.parse_args()

    base_dir = Path(settings.base_media_dir).resolve()
    db = SessionLocal()
    try:
        world_rows = db.query(World.slug, World.media_url).all()
        fragment_rows = db.query(Fragment.media_url).all()

        active_world_slugs = {slug for slug, _ in world_rows}
        referenced_urls = {
            url
            for url in (
                *(m for _, m in world_rows),
                *(m for (m,) in fragment_rows),
            )
            if url
        }
    finally:
        db.close()

    orphans = find_orphan_media_files(
        referenced_urls,
        min_age_seconds=max(0, args.min_age),
        base_dir=base_dir,
    )

    mode_label = "APPLY" if args.apply else "DRY-RUN"
    print(f"Mode : {mode_label} | Répertoire : {base_dir}")
    print(f"Médias référencés en BDD : {len(referenced_urls)} | Orphelins détectés : {len(orphans)}")

    deleted_files = 0
    for orphan in orphans:
        rel = orphan.relative_to(base_dir).as_posix()
        if args.apply:
            try:
                orphan.unlink()
                deleted_files += 1
                print(f"[SUPPRIMÉ] {rel}")
            except OSError as exc:
                print(f"[ERREUR] {rel} : {exc}", file=sys.stderr)
        else:
            print(f"[DRY-RUN] {rel}")

    if args.prune_empty_dirs:
        prune_empty_orphan_dirs(base_dir, active_world_slugs, apply=args.apply)

    if args.apply:
        print(f"Terminé : {deleted_files} fichier(s) orphelin(s) supprimé(s).")
    elif orphans:
        print("Relance avec --apply pour supprimer définitivement ces fichiers.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
