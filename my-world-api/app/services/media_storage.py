import logging
import re
import secrets
import shutil
import time
from pathlib import Path

from app.core.config import settings
from app.core.validation import SLUG_PATTERN, SLUG_REGEX

logger = logging.getLogger(__name__)

# Existing legacy DB records (e.g. frag_1) may contain underscores; still strictly blocks dots, slashes, and `..`
LEGACY_SAFE_SEGMENT_REGEX = re.compile(r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$")

ALLOWED_MEDIA_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".avif",
    ".mp4",
    ".webm",
    ".glb",
    ".gltf",
    ".mp3",
    ".wav",
    ".pdf",
}


class MediaStorageError(Exception):
    """Raised when media directory validation, upload validation, or filesystem IO fails."""


def validate_safe_slug(slug: str, field_name: str = "slug") -> str:
    if not slug or not SLUG_REGEX.fullmatch(slug):
        raise MediaStorageError(
            f"{field_name} invalide '{slug}' : seuls a-z, 0-9 et tirets simples sont autorisés."
        )
    return slug


def _validate_existing_segment(segment: str, field_name: str) -> str:
    if not segment or not LEGACY_SAFE_SEGMENT_REGEX.fullmatch(segment):
        raise MediaStorageError(
            f"{field_name} invalide '{segment}' pour le stockage de fichier."
        )
    return segment


def sanitize_upload_filename(
    raw_filename: str | None,
    *,
    unique_suffix: bool = True,
) -> str:
    basename = Path(raw_filename or "").name.strip()
    if not basename:
        raise MediaStorageError("Nom de fichier manquant.")

    ext = Path(basename).suffix.lower()
    if ext not in ALLOWED_MEDIA_EXTENSIONS:
        allowed_list = ", ".join(sorted(ALLOWED_MEDIA_EXTENSIONS))
        raise MediaStorageError(
            f"Extension '{ext or '(aucune)'}' non autorisée. Formats acceptés : {allowed_list}."
        )

    raw_stem = Path(basename).stem.lower()
    clean_stem = re.sub(r"[^a-z0-9_-]+", "-", raw_stem).strip("-_")[:64]
    if not clean_stem:
        clean_stem = "media"

    if unique_suffix:
        suffix = secrets.token_hex(4)
        return f"{clean_stem}-{suffix}{ext}"
    return f"{clean_stem}{ext}"


def _resolve_within_base(base_dir: Path, *parts: str) -> Path:
    base_resolved = base_dir.resolve()
    target_resolved = base_resolved.joinpath(*parts).resolve()
    if not target_resolved.is_relative_to(base_resolved) or target_resolved == base_resolved:
        raise MediaStorageError("Chemin média refusé (hors répertoire autorisé).")
    return target_resolved


def _validate_file_size(data: bytes) -> None:
    if not data:
        raise MediaStorageError("Le fichier envoyé est vide.")
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(data) > max_bytes:
        raise MediaStorageError(
            f"Fichier trop volumineux (limite : {settings.max_upload_size_mb} Mo)."
        )


def resolve_public_media_url_to_path(
    media_url: str | None,
    base_dir: Path | None = None,
) -> Path | None:
    """
    Converts a public media URL (e.g. `/ref/worlds/<world>/cover-a1b2c3d4.jpg`)
    into a verified Path strictly inside `BASE_MEDIA_DIR`, or returns None if external/invalid.
    """
    if not media_url:
        return None
    clean_url = media_url.split("?", 1)[0].strip()
    prefix = f"{settings.media_public_prefix.rstrip('/')}/"
    if not clean_url.startswith(prefix):
        return None

    rel_str = clean_url[len(prefix) :].strip("/")
    if not rel_str:
        return None

    parts = [part for part in rel_str.split("/") if part]
    if any(part in {".", ".."} or "\\" in part for part in parts):
        return None

    root = base_dir if base_dir is not None else Path(settings.base_media_dir)
    try:
        return _resolve_within_base(root, *parts)
    except MediaStorageError:
        return None


def delete_media_file_by_url(
    media_url: str | None,
    base_dir: Path | None = None,
) -> bool:
    """
    Safely removes a single media file referenced by `media_url` after a DB commit.
    Never raises on filesystem error (logs warning instead so HTTP requests stay clean).
    """
    target = resolve_public_media_url_to_path(media_url, base_dir=base_dir)
    if target is None:
        return False
    try:
        if target.is_file():
            target.unlink()
            logger.info("Ancien fichier média supprimé : %s", target)
            return True
    except OSError:
        logger.warning("Impossible de supprimer le fichier média : %s", target, exc_info=True)
    return False


def delete_world_media_dir(
    world_slug: str,
    base_dir: Path | None = None,
) -> bool:
    """Safely removes `<BASE_MEDIA_DIR>/<world_slug>` after a World deletion commit."""
    try:
        safe_world_slug = _validate_existing_segment(world_slug, "world_slug")
        root = base_dir if base_dir is not None else Path(settings.base_media_dir)
        target = _resolve_within_base(root, safe_world_slug)
        if target.is_dir():
            shutil.rmtree(target)
            logger.info("Dossier média du world supprimé : %s", target)
            return True
    except (MediaStorageError, OSError):
        logger.warning("Impossible de supprimer le dossier média du world '%s'", world_slug, exc_info=True)
    return False


def delete_fragment_media_dir(
    world_slug: str,
    fragment_slug: str,
    base_dir: Path | None = None,
) -> bool:
    """Safely removes `<BASE_MEDIA_DIR>/<world_slug>/fragments/<fragment_slug>` after Fragment deletion."""
    try:
        safe_world_slug = _validate_existing_segment(world_slug, "world_slug")
        safe_fragment_slug = _validate_existing_segment(fragment_slug, "fragment_slug")
        root = base_dir if base_dir is not None else Path(settings.base_media_dir)
        target = _resolve_within_base(root, safe_world_slug, "fragments", safe_fragment_slug)
        if target.is_dir():
            shutil.rmtree(target)
            logger.info("Dossier média du fragment supprimé : %s", target)
            return True
    except (MediaStorageError, OSError):
        logger.warning(
            "Impossible de supprimer le dossier média du fragment '%s/%s'",
            world_slug,
            fragment_slug,
            exc_info=True,
        )
    return False


def find_orphan_media_files(
    referenced_urls: set[str],
    *,
    min_age_seconds: int = 300,
    base_dir: Path | None = None,
) -> list[Path]:
    """
    Returns all regular files inside `BASE_MEDIA_DIR` not referenced by any active DB `media_url`
    and older than `min_age_seconds` (grace period protecting in-flight uploads).
    """
    root = (base_dir if base_dir is not None else Path(settings.base_media_dir)).resolve()
    if not root.is_dir():
        return []

    referenced_paths: set[Path] = set()
    for url in referenced_urls:
        resolved = resolve_public_media_url_to_path(url, base_dir=root)
        if resolved is not None:
            referenced_paths.add(resolved)

    now = time.time()
    orphans: list[Path] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        resolved = path.resolve()
        if not resolved.is_relative_to(root):
            continue
        if resolved in referenced_paths:
            continue
        try:
            age = now - resolved.stat().st_mtime
        except OSError:
            continue
        if age >= min_age_seconds:
            orphans.append(resolved)

    return orphans


def ensure_world_media_dir(world_slug: str, base_dir: Path | None = None) -> Path:
    """
    Creates `<BASE_MEDIA_DIR>/<world_slug>/fragments` after verifying strict slug format
    and `Path.resolve()` containment inside `BASE_MEDIA_DIR`.
    """
    safe_world_slug = validate_safe_slug(world_slug, "world_slug")
    root = base_dir if base_dir is not None else Path(settings.base_media_dir)
    target = _resolve_within_base(root, safe_world_slug, "fragments")

    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        logger.exception("Impossible de créer le dossier média pour le world '%s'", safe_world_slug)
        raise MediaStorageError(
            f"Impossible de créer le dossier média du world '{safe_world_slug}' sur le disque."
        ) from exc

    return target


def ensure_fragment_media_dir(
    world_slug: str,
    fragment_slug: str,
    base_dir: Path | None = None,
) -> Path:
    """
    Creates `<BASE_MEDIA_DIR>/<world_slug>/fragments/<fragment_slug>` after verifying
    strict slug format and `Path.resolve()` containment inside `BASE_MEDIA_DIR`.
    """
    safe_world_slug = validate_safe_slug(world_slug, "world_slug")
    safe_fragment_slug = validate_safe_slug(fragment_slug, "fragment_slug")
    root = base_dir if base_dir is not None else Path(settings.base_media_dir)
    target = _resolve_within_base(root, safe_world_slug, "fragments", safe_fragment_slug)

    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        logger.exception(
            "Impossible de créer le dossier média pour le fragment '%s/%s'",
            safe_world_slug,
            safe_fragment_slug,
        )
        raise MediaStorageError(
            f"Impossible de créer le dossier média du fragment '{safe_fragment_slug}' sur le disque."
        ) from exc

    return target


def save_world_media_file(
    world_slug: str,
    filename: str | None,
    data: bytes,
    base_dir: Path | None = None,
) -> str:
    """
    Saves an uploaded file under `<BASE_MEDIA_DIR>/<world_slug>/<safe_filename>-<hex>.<ext>`
    and returns its public URL (`/ref/worlds/<world_slug>/<safe_filename>-<hex>.<ext>`).
    """
    safe_world_slug = _validate_existing_segment(world_slug, "world_slug")
    safe_filename = sanitize_upload_filename(filename, unique_suffix=True)
    _validate_file_size(data)

    root = base_dir if base_dir is not None else Path(settings.base_media_dir)
    folder = _resolve_within_base(root, safe_world_slug)
    file_path = _resolve_within_base(root, safe_world_slug, safe_filename)

    try:
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "fragments").mkdir(parents=True, exist_ok=True)
        file_path.write_bytes(data)
    except OSError as exc:
        logger.exception("Impossible d'écrire le fichier média pour le world '%s'", safe_world_slug)
        raise MediaStorageError(
            f"Impossible d'enregistrer le fichier du world '{safe_world_slug}' sur le disque."
        ) from exc

    prefix = settings.media_public_prefix.rstrip("/")
    return f"{prefix}/{safe_world_slug}/{safe_filename}"


def save_fragment_media_file(
    world_slug: str,
    fragment_slug: str,
    filename: str | None,
    data: bytes,
    base_dir: Path | None = None,
) -> str:
    """
    Saves an uploaded file under `<BASE_MEDIA_DIR>/<world_slug>/fragments/<fragment_slug>/<safe_filename>-<hex>.<ext>`
    and returns its public URL (`/ref/worlds/<world_slug>/fragments/<fragment_slug>/<safe_filename>-<hex>.<ext>`).
    """
    safe_world_slug = _validate_existing_segment(world_slug, "world_slug")
    safe_fragment_slug = _validate_existing_segment(fragment_slug, "fragment_slug")
    safe_filename = sanitize_upload_filename(filename, unique_suffix=True)
    _validate_file_size(data)

    root = base_dir if base_dir is not None else Path(settings.base_media_dir)
    folder = _resolve_within_base(root, safe_world_slug, "fragments", safe_fragment_slug)
    file_path = _resolve_within_base(
        root, safe_world_slug, "fragments", safe_fragment_slug, safe_filename
    )

    try:
        folder.mkdir(parents=True, exist_ok=True)
        file_path.write_bytes(data)
    except OSError as exc:
        logger.exception(
            "Impossible d'écrire le fichier média pour le fragment '%s/%s'",
            safe_world_slug,
            safe_fragment_slug,
        )
        raise MediaStorageError(
            f"Impossible d'enregistrer le fichier du fragment '{safe_fragment_slug}' sur le disque."
        ) from exc

    prefix = settings.media_public_prefix.rstrip("/")
    return f"{prefix}/{safe_world_slug}/fragments/{safe_fragment_slug}/{safe_filename}"


__all__ = [
    "SLUG_PATTERN",
    "ALLOWED_MEDIA_EXTENSIONS",
    "MediaStorageError",
    "validate_safe_slug",
    "sanitize_upload_filename",
    "resolve_public_media_url_to_path",
    "delete_media_file_by_url",
    "delete_world_media_dir",
    "delete_fragment_media_dir",
    "find_orphan_media_files",
    "ensure_world_media_dir",
    "ensure_fragment_media_dir",
    "save_world_media_file",
    "save_fragment_media_file",
]
