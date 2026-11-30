"""
Centralized application settings.

All configuration is loaded from environment variables (or a .env file in
development). Nothing sensitive is hard-coded here, so this file is safe to
commit.
"""
import json
import secrets
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- App ---
    APP_NAME: str = "SonicFlow"
    ENVIRONMENT: str = "development"  # development | staging | production
    DEBUG: bool = True

    # --- Database ---
    # Use SQLite by default for local development so the app runs without a separate Postgres instance.
    DATABASE_URL: str = "sqlite:///./local.db"

    # --- Auth / JWT ---
    # Signs logins. When empty, a random key is made once and kept beside the database.
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14

    # --- CORS ---
    CORS_ORIGINS: list[str] | str = ["http://localhost:3000", "http://localhost:3001"]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        """Parse CORS_ORIGINS from JSON string if needed."""
        if isinstance(v, str):
            try:
                return json.loads(v)
            except json.JSONDecodeError:
                # If it's a single origin string, return as list
                return [v]
        return v

    # --- AI provider keys (used by later modules; loaded now so .env is stable) ---
    OPENAI_API_KEY: str | None = None
    OPENAI_MODEL: str = "gpt-4o-mini"

    # --- Speech ---
    # Folder with Shruti's model files. If it's missing, they download on first use.
    SHRUTI_MODEL_DIR: str = "/models/shruti"
    # Pitch/volume analysis of the raw audio. Disable on very slow hosts.
    ENABLE_PROSODY: bool = True


def saved_login_key(database_url: str) -> str:
    """The repo is public, so a fixed default key would let anyone forge a login."""
    folder = Path(database_url.removeprefix("sqlite:///")).parent if database_url.startswith("sqlite:///") else Path(".")
    path = folder / "jwt_secret"
    try:
        with open(path, "x", encoding="utf-8") as f:
            f.write(secrets.token_urlsafe(48))
    except FileExistsError:
        pass
    key = path.read_text(encoding="utf-8").strip()
    if not key:
        raise RuntimeError(f"{path} is empty. Delete it and restart to make a new login key.")
    return key


@lru_cache
def get_settings() -> Settings:
    """Cached settings instance — env is only parsed once per process."""
    s = Settings()
    s.JWT_SECRET_KEY = s.JWT_SECRET_KEY or saved_login_key(s.DATABASE_URL)
    return s


settings = get_settings()
