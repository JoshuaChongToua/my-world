from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "My World API"
    app_env: str = "development"
    app_debug: bool = True
    database_url: str = "mysql+pymysql://root:root@localhost:3307/my_world"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Auth & JWT Cookie
    secret_key: str = "dev-insecure-change-me-in-env-with-64-chars-minimum"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    auth_cookie_name: str = "my_world_session"
    cookie_secure: bool = False

    # Admin seed credentials (used only by scripts/seed_admin.py)
    admin_username: str = "admin"
    admin_password: str = ""

    # Local media directory root (strictly bounded via Path.resolve())
    base_media_dir: str = "./media"
    media_public_prefix: str = "/ref/worlds"
    max_upload_size_mb: int = 25

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
