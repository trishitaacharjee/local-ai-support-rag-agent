"""Application configuration using environment variables with 100% local defaults."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Runtime settings for the local RAG support agent."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Local AI Customer Support Agent"
    sample_docs_dir: Path = BACKEND_DIR / "sample_docs"
    chroma_dir: Path = BACKEND_DIR / "chroma_db"
    data_dir: Path = BACKEND_DIR / "data"
    audit_log_path: Path = BACKEND_DIR / "data" / "qa_audit.json"
    collection_name: str = "support_knowledge_base"

    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    ollama_timeout_seconds: float = 25.0

    similarity_threshold: float = 0.30
    top_k: int = 4
    chunk_size: int = 650
    chunk_overlap: int = 120


settings = Settings()
