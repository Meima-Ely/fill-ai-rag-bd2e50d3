"""Agent 2 - Contrôleur : vérifie que la demande est complète et prépare le résumé."""
import json
import re

from crewai import Agent, Task

from config import DEVISE, ENTREPRISE, llm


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


def tache_controle(controleur: Agent, analyse: Task, lang: str = "fr") -> Task:
    if lang == "ar":
        consigne_langue = (
            "LANGUE OBLIGATOIRE : ARABE. La demande du directeur est en arabe. Écris « prompt », « resume » "
            "et chaque élément de « manquant » UNIQUEMENT en arabe standard moderne, sans aucun mot français, "
            "même si l'analyse précédente est en français. "
        )
    else:
        consigne_langue = "LANGUE : écris « prompt », « resume » et « manquant » en français. "
    return Task(
        description=(
            "Vérifie l'analyse.\n"
            "Les SEULES informations obligatoires sont : le type de document, le prénom ou le nom du "
            "destinataire, un e-mail valide et l'objet. Pour un devis ou une facture, le montant est aussi obligatoire.\n"
            "Ne demande JAMAIS au directeur les informations personnelles du destinataire (nom complet, "
            "date de naissance, adresse, téléphone, pièce d'identité, fonction ou titre) : le destinataire "
            "les remplira lui-même dans le formulaire du document avant de signer.\n"
            "Si la date de début n'est pas donnée, écris « à compter de la date de signature ». "
            "Si les modalités de paiement ne sont pas données, prévois un paiement par virement à la fin de la prestation.\n\n"
            + consigne_langue
            + "Garde la devise indiquée "
            f"(riyal saoudien = ريال سعودي) ; s'il n'y en a pas, la devise est : {DEVISE}.\n\n"
            "Réponds UNIQUEMENT avec un objet JSON contenant les clés suivantes :\n"
            '- "template_type" : "contract", "nda", "quote" ou "invoice"\n'
            '- "signer_name" : nom du destinataire\n'
            '- "signer_email" : e-mail du destinataire\n'
            f'- "prompt" : description complète du document à rédiger, dans la langue de la demande, au nom de {ENTREPRISE}, '
            "avec toutes les informations connues (durée, montant et devise, objet, dates). Termine par : "
            "« Le destinataire doit compléter lui-même ses informations personnelles. » "
            "(en arabe : « يكمل العميل بياناته الشخصية بنفسه قبل التوقيع. »)\n"
            '- "objet" : l\'objet en 6 mots maximum (ex. « ترميم فيلا بالنرجس »)\n'
            '- "montant" : le montant avec sa devise (ex. « 85,000 ريال سعودي »), ou "" s\'il n\'est pas donné\n'
            '- "duree" : la durée (ex. « شهران »), ou "" si elle n\'est pas donnée\n'
            '- "resume" : une seule ligne courte (15 mots maximum), sans phrase du type « toutes les informations sont présentes »\n'
            '- "manquant" : liste des informations OBLIGATOIRES manquantes (liste vide si tout est bon)'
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
