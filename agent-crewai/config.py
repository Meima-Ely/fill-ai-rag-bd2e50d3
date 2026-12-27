"""Configuration partagée : clés, modèle Gemini et nom de l'entreprise."""
import os

from crewai import LLM
from dotenv import load_dotenv

load_dotenv()

# Nom de l'entreprise (modifiable dans .env : ENTREPRISE=...)
ENTREPRISE = os.environ.get("ENTREPRISE", "Richat Partners")
# Devise utilisée quand le message n'en précise pas (ex. démo Arabie : DEVISE=ريال سعودي)
DEVISE = os.environ.get("DEVISE", "MRU")

TELEGRAM_BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
ALLOWED_USER_IDS = {
    int(x) for x in os.environ.get("ALLOWED_USER_IDS", "").replace(" ", "").split(",") if x
}
FILLAI_MCP_URL = os.environ["FILLAI_MCP_URL"]
FILLAI_MCP_TOKEN = os.environ["FILLAI_MCP_TOKEN"]

# Le "cerveau" commun aux 3 agents
llm = LLM(
    model=os.environ.get("GEMINI_MODEL", "gemini/gemini-flash-latest"),
    api_key=os.environ["GEMINI_API_KEY"],
    temperature=0.2,
)
