"""Agent 2 - Contrôleur : vérifie que la demande est complète et prépare le résumé."""
import json
import re

from crewai import Agent, Task

from config import ENTREPRISE, llm


def creer_controleur() -> Agent:
    return Agent(
        role="Contrôleur qualité",
        goal="Vérifier que la demande est complète et cohérente avant toute rédaction",
        backstory=(
            "Tu es rigoureux. Un document ne part jamais s'il manque le nom du destinataire, "
            "un e-mail valide ou l'objet du document. Tu prépares un résumé clair pour le directeur."
        ),
        llm=llm,
        allow_delegation=False,
        verbose=True,
    )


def tache_controle(controleur: Agent, analyse: Task) -> Task:
    return Task(
        description=(
            "Vérifie l'analyse. Les informations obligatoires sont : le type de document, le nom "
            "du destinataire, un e-mail valide et l'objet du document. Le montant est obligatoire "
            "pour un devis ou une facture.\n"
            "Réponds UNIQUEMENT avec un objet JSON contenant les clés suivantes :\n"
            '- "template_type" : "contract", "nda", "quote" ou "invoice"\n'
            '- "signer_name" : nom du destinataire\n'
            '- "signer_email" : e-mail du destinataire\n'
            f'- "prompt" : description complète du document à rédiger, en français, au nom de {ENTREPRISE}, '
            "avec toutes les informations (durée, montant en MRU, objet, dates)\n"
            '- "resume" : résumé de 2 à 4 lignes pour le directeur\n'
            '- "manquant" : liste des informations obligatoires manquantes (liste vide si tout est bon)'
        ),
        expected_output="Un objet JSON valide, sans aucun texte autour.",
        agent=controleur,
        context=[analyse],
    )


def lire_json(texte: str) -> dict:
    """Récupère l'objet JSON renvoyé par le Contrôleur."""
    bloc = re.search(r"\{.*\}", texte.strip(), re.S)
    if not bloc:
        raise ValueError(f"Le Contrôleur n'a pas renvoyé de JSON : {texte[:300]}")
    return json.loads(bloc.group(0))
