"""Application settings, read from environment variables or a .env file."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="PE_", extra="ignore")

    # Default points at the Postgres container from docker-compose.yml.
    database_url: str = "postgresql+psycopg://public_edge:public_edge@localhost:5432/public_edge"

    # The SEC asks every automated client to identify itself with a name and email.
    # https://www.sec.gov/os/accessing-edgar-data
    sec_user_agent: str = "Public Edge research project contact@example.com"


@lru_cache
def get_settings() -> Settings:
    return Settings()
