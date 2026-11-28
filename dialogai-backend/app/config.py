"""
Centralized application settings.

All configuration is loaded from environment variables (or a .env file in
development). Nothing sensitive is hard-coded here, so this file is safe to
commit.
"""
import json
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- App ---
    APP_NAME: str = "DialogAI"
    ENVIRONMENT: str = "development"  # development | staging | production
    DEBUG: bool = True

    # --- Database ---
    # Use SQLite by default for local development so the app runs without a separate Postgres instance.
    DATABASE_URL: str = "sqlite:///./local.db"

    # --- Auth / JWT ---
    JWT_SECRET_KEY: str = "CHANGE_ME_IN_PRODUCTION"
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
    # "tiny" is fastest but misses words; "base" is a good accuracy/speed
    # balance on CPU; "small" helps with accented speech.
    WHISPER_MODEL: str = "base"
    # Pitch/volume analysis of the raw audio. Disable on very slow hosts.
    ENABLE_PROSODY: bool = True


@lru_cache
def get_settings() -> Settings:
    """Cached settings instance — env is only parsed once per process."""
    return Settings()


settings = get_settings()
