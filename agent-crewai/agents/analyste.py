"""Agent 1 - Analyste : comprend le message du directeur et extrait les informations."""
from crewai import Agent, Task

from config import ENTREPRISE, llm


def creer_analyste() -> Agent:
    return Agent(
        role="Analyste des demandes",
        goal="Comprendre la demande du directeur et en extraire toutes les informations utiles",
        backstory=(
            f"Tu es l'assistant administratif de {ENTREPRISE}. Tu lis les demandes "
            "envoyées sur Telegram, en français ou en arabe, et tu repères le type de document "
            "(contrat, accord de confidentialité, devis ou facture), le destinataire, son e-mail, "
            "la durée, le montant avec sa devise (MRU, riyal saoudien…) et l'objet."
        ),
        llm=llm,
        allow_delegation=False,
        verbose=True,
    )


def tache_analyse(analyste: Agent, message: str, lang: str = "fr") -> Task:
    consigne_langue = (
        "Rédige toute ta réponse en arabe (arabe standard moderne).\n" if lang == "ar"
        else "Rédige ta réponse en français.\n"
    )
    return Task(
        description=(
            f"Message du directeur : « {message} »\n\n"
            "Extrais : le type de document, le nom du destinataire, son e-mail, la durée, "
            "le montant et sa devise, l'objet et tout autre détail utile. Indique ce qui manque.\n"
            "Ne compte PAS comme manquantes les informations personnelles du destinataire (nom complet, "
            "date de naissance, adresse, téléphone, fonction) : il les remplira lui-même avant de signer.\n"
            + consigne_langue
        ),
        expected_output="La liste des informations trouvées et la liste de celles qui manquent.",
        agent=analyste,
    )
