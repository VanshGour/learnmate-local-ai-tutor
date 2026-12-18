from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    """Application configuration loaded from environment or defaults."""

    app_name: str = "LearnMate — Personalized Local AI Tutor"
    database_url: str = f"sqlite:///{(DATA_DIR / 'learnmate.db').as_posix()}"
    ollama_base_url: str = "http://localhost:11434"
    default_chat_model: str = "llama3.1:8b"
    default_vision_model: str = "llama3.2-vision"
    default_embed_model: str = "nomic-embed-text"
    openai_api_base: str = ""
    openai_api_key: str = ""
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    model_config = SettingsConfigDict(env_file=".env", env_prefix="LEARNMATE_", extra="ignore")


settings = Settings()
