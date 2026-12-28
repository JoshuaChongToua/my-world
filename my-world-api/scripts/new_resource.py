#!/usr/bin/env python3
"""Generate a full FastAPI resource (model, schemas, repository, service, routes).

Examples:
    python scripts/new_resource.py character
    python scripts/new_resource.py character name:str:120 role:str bio:text? world_id:fk:worlds
    python scripts/new_resource.py category --plural categories name:str
    python scripts/new_resource.py item title:str price:float --dry-run
"""

from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
APP_DIR = ROOT_DIR / "app"

FIELD_PATTERN = re.compile(
    r"^(?P<name>[a-z][a-z0-9_]*):(?:"
    r"(?P<kind>str|text|int|float|bool)(?:\((?P<len_paren>\d+)\)|:(?P<len_colon>\d+))?"
    r"|fk:(?P<fk_target>[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)?)"
    r")(?P<optional>\?)?$"
)


@dataclass(frozen=True)
class FieldSpec:
    name: str
    kind: str
    length: int | None
    optional: bool
    fk_target: str | None = None

    @property
    def is_fk(self) -> bool:
        return self.kind == "fk"

    @property
    def py_type(self) -> str:
        mapping = {
            "str": "str",
            "text": "str",
            "int": "int",
            "float": "float",
            "bool": "bool",
            "fk": "int",
        }
        return mapping[self.kind]

    @property
    def sa_imports(self) -> set[str]:
        mapping = {
            "str": {"String"},
            "text": {"Text"},
            "int": {"Integer"},
            "float": {"Float"},
            "bool": {"Boolean"},
            "fk": {"ForeignKey", "Integer"},
        }
        return mapping[self.kind]

    @property
    def sa_column_type(self) -> str:
        if self.kind == "str":
            return f"String({self.length or 255})"
        if self.kind == "fk":
            return "Integer"
        return next(iter(self.sa_imports))

    def to_model_line(self) -> str:
        py_annot = f"{self.py_type} | None" if self.optional else self.py_type
        nullable = "True" if self.optional else "False"
        if self.is_fk:
            ondelete = "SET NULL" if self.optional else "CASCADE"
            return (
                f"    {self.name}: Mapped[{py_annot}] = mapped_column(\n"
                f'        Integer, ForeignKey("{self.fk_target}", ondelete="{ondelete}"), '
                f"nullable={nullable}, index=True\n"
                "    )"
            )
        return (
            f"    {self.name}: Mapped[{py_annot}] = mapped_column("
            f"{self.sa_column_type}, nullable={nullable})"
        )

    def to_base_schema_line(self) -> str:
        constraints: list[str] = []
        if self.kind == "str":
            max_len = self.length or 255
            if not self.optional:
                constraints.append("min_length=1")
            constraints.append(f"max_length={max_len}")

        if self.optional:
            py_annot = f"{self.py_type} | None"
            if constraints:
                joined = ", ".join(constraints)
                return f"    {self.name}: {py_annot} = Field(default=None, {joined})"
            return f"    {self.name}: {py_annot} = None"

        if constraints:
            joined = ", ".join(constraints)
            return f"    {self.name}: {self.py_type} = Field(..., {joined})"
        return f"    {self.name}: {self.py_type}"

    def to_update_schema_line(self) -> str:
        constraints: list[str] = []
        if self.kind == "str":
            max_len = self.length or 255
            if not self.optional:
                constraints.append("min_length=1")
            constraints.append(f"max_length={max_len}")

        if constraints:
            joined = ", ".join(constraints)
            return f"    {self.name}: {self.py_type} | None = Field(default=None, {joined})"
        return f"    {self.name}: {self.py_type} | None = None"


def to_snake_case(value: str) -> str:
    value = value.strip().replace("-", "_").replace(" ", "_")
    value = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", value)
    value = re.sub(r"_+", "_", value).lower().strip("_")
    if not re.match(r"^[a-z][a-z0-9_]*$", value):
        raise ValueError(
            f"Nom de ressource invalide : '{value}' (utilisez snake_case, ex: 'character')."
        )
    return value


def to_pascal_case(snake: str) -> str:
    return "".join(part.capitalize() for part in snake.split("_"))


def pluralize(snake: str) -> str:
    if snake.endswith("y") and len(snake) > 1 and snake[-2] not in "aeiou":
        return f"{snake[:-1]}ies"
    if snake.endswith(("s", "x", "z", "ch", "sh")):
        return f"{snake}es"
    return f"{snake}s"


def parse_fields(raw_fields: list[str]) -> list[FieldSpec]:
    if not raw_fields:
        return [
            FieldSpec(name="name", kind="str", length=150, optional=False),
            FieldSpec(name="description", kind="str", length=255, optional=True),
        ]

    specs: list[FieldSpec] = []
    seen: set[str] = set()
    for raw in raw_fields:
        match = FIELD_PATTERN.match(raw.strip())
        if not match:
            raise ValueError(
                f"Champ invalide : '{raw}'. Format attendu : nom:type[?], "
                "ex: name:str, title:str:120, bio:text?, world_id:fk:worlds, active:bool."
            )
        name = match.group("name")
        if name == "id":
            raise ValueError("Le champ 'id' est ajouté automatiquement, inutile de le préciser.")
        if name in seen:
            raise ValueError(f"Champ en double : '{name}'.")
        seen.add(name)

        fk_target = match.group("fk_target")
        if fk_target:
            target = fk_target if "." in fk_target else f"{fk_target}.id"
            specs.append(
                FieldSpec(
                    name=name,
                    kind="fk",
                    length=None,
                    optional=bool(match.group("optional")),
                    fk_target=target,
                )
            )
            continue

        kind = match.group("kind")
        length_str = match.group("len_paren") or match.group("len_colon")
        if length_str is not None and kind != "str":
            raise ValueError(f"La longueur '{length_str}' n'est supportée que pour le type 'str'.")

        specs.append(
            FieldSpec(
                name=name,
                kind=kind,
                length=int(length_str) if length_str else None,
                optional=bool(match.group("optional")),
            )
        )
    return specs


def render_model(pascal: str, plural: str, fields: list[FieldSpec]) -> str:
    sa_types: set[str] = {"Integer"}
    for field in fields:
        sa_types.update(field.sa_imports)
    field_lines = "\n".join(f.to_model_line() for f in fields)
    return (
        f"from sqlalchemy import {', '.join(sorted(sa_types))}\n"
        "from sqlalchemy.orm import Mapped, mapped_column\n"
        "\n"
        "from app.core.database import Base\n"
        "\n"
        "\n"
        f"class {pascal}(Base):\n"
        f'    __tablename__ = "{plural}"\n'
        "\n"
        "    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)\n"
        f"{field_lines}\n"
    )


def render_schemas(pascal: str, fields: list[FieldSpec]) -> str:
    uses_field = any(f.kind == "str" for f in fields)
    pydantic_imports = "BaseModel, ConfigDict, Field" if uses_field else "BaseModel, ConfigDict"
    base_lines = "\n".join(f.to_base_schema_line() for f in fields)
    update_lines = "\n".join(f.to_update_schema_line() for f in fields)
    return (
        f"from pydantic import {pydantic_imports}\n"
        "\n"
        "\n"
        f"class {pascal}Base(BaseModel):\n"
        f"{base_lines}\n"
        "\n"
        "\n"
        f"class {pascal}Create({pascal}Base):\n"
        "    pass\n"
        "\n"
        "\n"
        f"class {pascal}Update(BaseModel):\n"
        f"{update_lines}\n"
        "\n"
        "\n"
        f"class {pascal}Out({pascal}Base):\n"
        "    id: int\n"
        "\n"
        "    model_config = ConfigDict(from_attributes=True)\n"
    )


def render_repository(singular: str, pascal: str, fk_fields: list[FieldSpec]) -> str:
    extra_methods = ""
    for fk in fk_fields:
        extra_methods += (
            "\n"
            f"    def get_by_{fk.name}(self, {fk.name}: int) -> list[{pascal}]:\n"
            f"        return self.filter_by({fk.name}={fk.name})\n"
        )
    return (
        f"from app.models.{singular} import {pascal}\n"
        "from app.repositories.base_repository import BaseRepository\n"
        f"from app.schemas.{singular} import {pascal}Create, {pascal}Update\n"
        "\n"
        "\n"
        f"class {pascal}Repository(BaseRepository[{pascal}, {pascal}Create, {pascal}Update]):\n"
        f"    model = {pascal}\n"
        f"{extra_methods}"
    )


def render_service(
    singular: str, plural: str, pascal: str, fk_fields: list[FieldSpec]
) -> str:
    if not fk_fields:
        return (
            "from fastapi import HTTPException, status\n"
            "from sqlalchemy.orm import Session\n"
            "\n"
            f"from app.models.{singular} import {pascal}\n"
            f"from app.repositories.{singular}_repository import {pascal}Repository\n"
            f"from app.schemas.{singular} import {pascal}Create, {pascal}Update\n"
            "\n"
            "\n"
            f"class {pascal}Service:\n"
            "    def __init__(self, db: Session) -> None:\n"
            f"        self.repository = {pascal}Repository(db)\n"
            "\n"
            f"    def list_{plural}(self) -> list[{pascal}]:\n"
            "        return self.repository.get_all()\n"
            "\n"
            f"    def get_{singular}(self, item_id: int) -> {pascal}:\n"
            "        item = self.repository.get_by_id(item_id)\n"
            "        if not item:\n"
            "            raise HTTPException(\n"
            "                status_code=status.HTTP_404_NOT_FOUND,\n"
            f'                detail=f"{pascal} #{{item_id}} introuvable",\n'
            "            )\n"
            "        return item\n"
            "\n"
            f"    def create_{singular}(self, payload: {pascal}Create) -> {pascal}:\n"
            "        return self.repository.create(payload)\n"
            "\n"
            f"    def update_{singular}(self, item_id: int, payload: {pascal}Update) -> {pascal}:\n"
            f"        item = self.get_{singular}(item_id)\n"
            "        return self.repository.update(item, payload)\n"
            "\n"
            f"    def delete_{singular}(self, item_id: int) -> None:\n"
            f"        item = self.get_{singular}(item_id)\n"
            "        self.repository.delete(item)\n"
        )

    fk_params = ", ".join(f"{fk.name}: int | None = None" for fk in fk_fields)
    fk_kwargs = ", ".join(f"{fk.name}={fk.name}" for fk in fk_fields)
    return (
        "from fastapi import HTTPException, status\n"
        "from sqlalchemy.exc import IntegrityError\n"
        "from sqlalchemy.orm import Session\n"
        "\n"
        f"from app.models.{singular} import {pascal}\n"
        f"from app.repositories.{singular}_repository import {pascal}Repository\n"
        f"from app.schemas.{singular} import {pascal}Create, {pascal}Update\n"
        "\n"
        "\n"
        f"class {pascal}Service:\n"
        "    def __init__(self, db: Session) -> None:\n"
        f"        self.repository = {pascal}Repository(db)\n"
        "\n"
        f"    def list_{plural}(self, {fk_params}) -> list[{pascal}]:\n"
        f"        return self.repository.filter_by({fk_kwargs})\n"
        "\n"
        f"    def get_{singular}(self, item_id: int) -> {pascal}:\n"
        "        item = self.repository.get_by_id(item_id)\n"
        "        if not item:\n"
        "            raise HTTPException(\n"
        "                status_code=status.HTTP_404_NOT_FOUND,\n"
        f'                detail=f"{pascal} #{{item_id}} introuvable",\n'
        "            )\n"
        "        return item\n"
        "\n"
        f"    def create_{singular}(self, payload: {pascal}Create) -> {pascal}:\n"
        "        try:\n"
        "            return self.repository.create(payload)\n"
        "        except IntegrityError as exc:\n"
        "            self.repository.db.rollback()\n"
        "            raise HTTPException(\n"
        "                status_code=status.HTTP_400_BAD_REQUEST,\n"
        '                detail="Référence (clé étrangère) invalide ou contrainte violée",\n'
        "            ) from exc\n"
        "\n"
        f"    def update_{singular}(self, item_id: int, payload: {pascal}Update) -> {pascal}:\n"
        f"        item = self.get_{singular}(item_id)\n"
        "        try:\n"
        "            return self.repository.update(item, payload)\n"
        "        except IntegrityError as exc:\n"
        "            self.repository.db.rollback()\n"
        "            raise HTTPException(\n"
        "                status_code=status.HTTP_400_BAD_REQUEST,\n"
        '                detail="Référence (clé étrangère) invalide ou contrainte violée",\n'
        "            ) from exc\n"
        "\n"
        f"    def delete_{singular}(self, item_id: int) -> None:\n"
        f"        item = self.get_{singular}(item_id)\n"
        "        self.repository.delete(item)\n"
    )


def render_routes(
    singular: str, plural: str, pascal: str, fk_fields: list[FieldSpec]
) -> str:
    if fk_fields:
        fk_route_params = "\n".join(f"    {fk.name}: int | None = None," for fk in fk_fields)
        fk_call_args = ", ".join(f"{fk.name}={fk.name}" for fk in fk_fields)
        list_endpoint = (
            f'@router.get("", response_model=list[{pascal}Out])\n'
            f"def list_{plural}(\n"
            f"{fk_route_params}\n"
            f"    service: {pascal}Service = Depends(get_{singular}_service),\n"
            "):\n"
            f"    return service.list_{plural}({fk_call_args})\n"
        )
    else:
        list_endpoint = (
            f'@router.get("", response_model=list[{pascal}Out])\n'
            f"def list_{plural}(service: {pascal}Service = Depends(get_{singular}_service)):\n"
            f"    return service.list_{plural}()\n"
        )

    return (
        "from fastapi import APIRouter, Depends, Response, status\n"
        "from sqlalchemy.orm import Session\n"
        "\n"
        "from app.core.database import get_db\n"
        f"from app.schemas.{singular} import {pascal}Create, {pascal}Out, {pascal}Update\n"
        f"from app.services.{singular}_service import {pascal}Service\n"
        "\n"
        f'router = APIRouter(prefix="/{plural}", tags=["{plural}"])\n'
        "\n"
        "\n"
        f"def get_{singular}_service(db: Session = Depends(get_db)) -> {pascal}Service:\n"
        f"    return {pascal}Service(db)\n"
        "\n"
        "\n"
        f"{list_endpoint}\n"
        "\n"
        f'@router.get("/{{id}}", response_model={pascal}Out)\n'
        f"def get_{singular}(id: int, service: {pascal}Service = Depends(get_{singular}_service)):\n"
        f"    return service.get_{singular}(id)\n"
        "\n"
        "\n"
        f'@router.post("", response_model={pascal}Out, status_code=status.HTTP_201_CREATED)\n'
        f"def create_{singular}(\n"
        f"    payload: {pascal}Create,\n"
        f"    service: {pascal}Service = Depends(get_{singular}_service),\n"
        "):\n"
        f"    return service.create_{singular}(payload)\n"
        "\n"
        "\n"
        f'@router.patch("/{{id}}", response_model={pascal}Out)\n'
        f"def update_{singular}(\n"
        "    id: int,\n"
        f"    payload: {pascal}Update,\n"
        f"    service: {pascal}Service = Depends(get_{singular}_service),\n"
        "):\n"
        f"    return service.update_{singular}(id, payload)\n"
        "\n"
        "\n"
        '@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)\n'
        f"def delete_{singular}(\n"
        "    id: int,\n"
        f"    service: {pascal}Service = Depends(get_{singular}_service),\n"
        ") -> Response:\n"
        f"    service.delete_{singular}(id)\n"
        "    return Response(status_code=status.HTTP_204_NO_CONTENT)\n"
    )


def update_init_exports(init_path: Path, import_line: str, symbols: list[str], dry_run: bool) -> bool:
    content = init_path.read_text(encoding="utf-8") if init_path.exists() else ""
    original = content

    if import_line not in content:
        if "__all__" in content:
            content = content.replace("__all__", f"{import_line}\n\n__all__", 1)
            content = re.sub(r"\n{3,}__all__", "\n\n__all__", content)
        else:
            prefix = f"{content.rstrip()}\n" if content.strip() else ""
            content = f"{prefix}{import_line}\n"

    all_match = re.search(r"__all__\s*=\s*\[(?P<items>.*?)\]", content, flags=re.DOTALL)
    if all_match:
        existing_items = re.findall(r'["\']([^"\']+)["\']', all_match.group("items"))
        for sym in symbols:
            if sym not in existing_items:
                existing_items.append(sym)
        formatted = ", ".join(f'"{item}"' for item in existing_items)
        content = content[: all_match.start()] + f"__all__ = [{formatted}]" + content[all_match.end() :]
    else:
        formatted = ", ".join(f'"{sym}"' for sym in symbols)
        content = f"{content.rstrip()}\n\n__all__ = [{formatted}]\n"

    changed = content != original
    if changed and not dry_run:
        init_path.write_text(content, encoding="utf-8")
    return changed


def update_api_router(router_path: Path, plural: str, dry_run: bool) -> bool:
    content = router_path.read_text(encoding="utf-8")
    original = content

    import_match = re.search(r"^from app\.api\.routes import (?P<modules>.+)$", content, flags=re.MULTILINE)
    if import_match:
        modules = [m.strip() for m in import_match.group("modules").split(",") if m.strip()]
        if plural not in modules:
            modules.append(plural)
            new_import = f"from app.api.routes import {', '.join(modules)}"
            content = content[: import_match.start()] + new_import + content[import_match.end() :]
    else:
        content = f"from app.api.routes import {plural}\n" + content

    include_line = f"api_router.include_router({plural}.router)"
    if include_line not in content:
        content = f"{content.rstrip()}\n{include_line}\n"

    changed = content != original
    if changed and not dry_run:
        router_path.write_text(content, encoding="utf-8")
    return changed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Génère une ressource FastAPI complète (model, schemas, repository, service, routes)."
    )
    parser.add_argument("name", help="Nom au singulier de la ressource (ex: character, item, blog_post)")
    parser.add_argument(
        "fields",
        nargs="*",
        help="Champs au format nom:type[?] (types: str, str:N, text, int, float, bool, fk:table[.col])",
    )
    parser.add_argument("--plural", help="Nom au pluriel personnalisé (ex: categories)")
    parser.add_argument("--force", action="store_true", help="Écrase les fichiers existants")
    parser.add_argument("--dry-run", action="store_true", help="Affiche ce qui serait généré sans rien modifier")

    args = parser.parse_args(argv)

    try:
        singular = to_snake_case(args.name)
        plural = to_snake_case(args.plural) if args.plural else pluralize(singular)
        pascal = to_pascal_case(singular)
        fields = parse_fields(args.fields)
    except ValueError as exc:
        print(f"Erreur : {exc}", file=sys.stderr)
        return 1

    fk_fields = [f for f in fields if f.is_fk]

    files_to_create: dict[Path, str] = {
        APP_DIR / "models" / f"{singular}.py": render_model(pascal, plural, fields),
        APP_DIR / "schemas" / f"{singular}.py": render_schemas(pascal, fields),
        APP_DIR / "repositories" / f"{singular}_repository.py": render_repository(singular, pascal, fk_fields),
        APP_DIR / "services" / f"{singular}_service.py": render_service(singular, plural, pascal, fk_fields),
        APP_DIR / "api" / "routes" / f"{plural}.py": render_routes(singular, plural, pascal, fk_fields),
    }

    existing = [path for path in files_to_create if path.exists()]
    if existing and not args.force:
        print("Erreur : ces fichiers existent déjà (utilisez --force pour écraser) :", file=sys.stderr)
        for path in existing:
            print(f"  - {path.relative_to(ROOT_DIR)}", file=sys.stderr)
        return 1

    action_label = "[DRY-RUN] Serait créé" if args.dry_run else "Créé"
    for path, content in files_to_create.items():
        if not args.dry_run:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        print(f"  {action_label} : {path.relative_to(ROOT_DIR)}")

    wiring_updates: list[tuple[Path, bool]] = [
        (
            APP_DIR / "models" / "__init__.py",
            update_init_exports(
                APP_DIR / "models" / "__init__.py",
                f"from app.models.{singular} import {pascal}",
                [pascal],
                args.dry_run,
            ),
        ),
        (
            APP_DIR / "schemas" / "__init__.py",
            update_init_exports(
                APP_DIR / "schemas" / "__init__.py",
                f"from app.schemas.{singular} import {pascal}Base, {pascal}Create, {pascal}Out, {pascal}Update",
                [f"{pascal}Base", f"{pascal}Create", f"{pascal}Update", f"{pascal}Out"],
                args.dry_run,
            ),
        ),
        (
            APP_DIR / "repositories" / "__init__.py",
            update_init_exports(
                APP_DIR / "repositories" / "__init__.py",
                f"from app.repositories.{singular}_repository import {pascal}Repository",
                [f"{pascal}Repository"],
                args.dry_run,
            ),
        ),
        (
            APP_DIR / "services" / "__init__.py",
            update_init_exports(
                APP_DIR / "services" / "__init__.py",
                f"from app.services.{singular}_service import {pascal}Service",
                [f"{pascal}Service"],
                args.dry_run,
            ),
        ),
        (
            APP_DIR / "api" / "router.py",
            update_api_router(APP_DIR / "api" / "router.py", plural, args.dry_run),
        ),
    ]

    update_label = "[DRY-RUN] Serait mis à jour" if args.dry_run else "Mis à jour"
    for path, changed in wiring_updates:
        if changed:
            print(f"  {update_label} : {path.relative_to(ROOT_DIR)}")

    print()
    if args.dry_run:
        print(f"Aperçu terminé pour '{pascal}' (table '{plural}', route '/{plural}'). Aucun fichier modifié.")
    else:
        print(f"Ressource '{pascal}' générée (table '{plural}', route '/{plural}').")
        if fk_fields:
            filters = ", ".join(f"?{fk.name}=<id>" for fk in fk_fields)
            print(f"Filtre(s) disponible(s) sur GET /{plural} : {filters}")
        print(
            "Créez et appliquez ensuite la migration Alembic :\n"
            f'  docker compose exec api alembic revision --autogenerate -m "add_{plural}"\n'
            "  docker compose exec api alembic upgrade head"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
