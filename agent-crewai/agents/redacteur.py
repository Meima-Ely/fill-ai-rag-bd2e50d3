"""Agent 3 - Rédacteur : génère le document avec FillAI (par MCP) et l'envoie pour signature."""
from crewai import Agent, Crew, Task
from crewai_tools import MCPServerAdapter

from config import ENTREPRISE, FILLAI_MCP_TOKEN, FILLAI_MCP_URL, llm


def creer_redacteur(outils) -> Agent:
    return Agent(
        role="Rédacteur de documents",
        goal="Générer le document avec FillAI et l'envoyer au destinataire pour signature",
        backstory=(
            f"Tu rédiges les documents officiels de {ENTREPRISE}. Tu utilises uniquement l'outil "
            "FillAI create_and_send_contract, qui génère le PDF et envoie l'e-mail de signature."
        ),
        tools=outils,
        llm=llm,
        allow_delegation=False,
        verbose=True,
    )


MESSAGES = {
    "fr": "Merci de compléter vos informations et de signer ce document. Pour toute question, n'hésitez pas à nous contacter.",
    "ar": "يُرجى إكمال بياناتك وتوقيع المستند. لأي استفسار لا تتردد في التواصل معنا.",
}


def tache_redaction(redacteur: Agent, d: dict) -> Task:
    message = MESSAGES.get(d.get("langue", "fr"), MESSAGES["fr"])
    return Task(
        description=(
            "Appelle l'outil create_and_send_contract une seule fois avec exactement ces valeurs :\n"
            f"- template_type : {d['template_type']}\n"
            f"- prompt : {d['prompt']}\n"
            f"- signer_name : {d['signer_name']}\n"
            f"- signer_email : {d['signer_email']}\n"
            f"- message : {message}\n"
            "Ensuite, donne le titre du document et le lien de signature (sign_url) renvoyés par l'outil. "
            "Si l'outil renvoie des « references » non vides, ajoute une dernière ligne exactement sous la forme : "
            "REFERENCES: nom1 | nom2"
        ),
        expected_output="Le titre du document et le lien de signature.",
        agent=redacteur,
    )


def rediger_et_envoyer(d: dict) -> str:
    """Connecte le Rédacteur au serveur MCP de FillAI, puis lance sa tâche."""
    serveur = {
        "url": FILLAI_MCP_URL,
        "transport": "streamable-http",
        "headers": {"Authorization": f"Bearer {FILLAI_MCP_TOKEN}"},
    }
    with MCPServerAdapter(serveur) as outils:
        outils_utiles = [o for o in outils if "create_and_send_contract" in o.name] or list(outils)
        redacteur = creer_redacteur(outils_utiles)
        resultat = Crew(agents=[redacteur], tasks=[tache_redaction(redacteur, d)], verbose=True).kickoff()
        return getattr(resultat, "raw", str(resultat))
