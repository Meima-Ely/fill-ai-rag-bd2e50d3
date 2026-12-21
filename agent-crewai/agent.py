"""
Assistant Telegram multi-agents (CrewAI) pour FillAI.

Trois agents travaillent ensemble :
  1. Analyste    : comprend le message du directeur et extrait les informations.
  2. Contrôleur  : vérifie qu'il ne manque rien et prépare un résumé à valider.
  3. Rédacteur   : appelle FillAI par MCP pour générer le document et l'envoyer
                   au client pour signature.

Le directeur valide toujours avec un bouton avant l'envoi.
Lancement : python agent.py   (les réflexions des agents s'affichent dans le terminal)
"""
import asyncio
import json
import logging
import os
import re

from dotenv import load_dotenv
from crewai import LLM, Agent, Crew, Process, Task
from crewai_tools import MCPServerAdapter
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.constants import ChatAction
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

load_dotenv()
logging.basicConfig(format="%(asctime)s %(levelname)s %(message)s", level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)

TELEGRAM_BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
ALLOWED_USER_IDS = {
    int(x) for x in os.environ.get("ALLOWED_USER_IDS", "").replace(" ", "").split(",") if x
}
FILLAI_MCP_URL = os.environ["FILLAI_MCP_URL"]
FILLAI_MCP_TOKEN = os.environ["FILLAI_MCP_TOKEN"]

llm = LLM(
    model=os.environ.get("GEMINI_MODEL", "gemini/gemini-flash-latest"),
    api_key=os.environ["GEMINI_API_KEY"],
    temperature=0.2,
)

ENTREPRISE = "Richat Partners"
TYPES = {"contract": "Contrat", "nda": "Accord de confidentialité", "quote": "Devis", "invoice": "Facture"}


# ---------------------------------------------------------------------------
# Étape 1 : Analyste + Contrôleur (pas d'outil, ils réfléchissent seulement)
# ---------------------------------------------------------------------------
def extraire_json(texte: str) -> dict:
    texte = texte.strip()
    bloc = re.search(r"\{.*\}", texte, re.S)
    if not bloc:
        raise ValueError(f"Le Contrôleur n'a pas renvoyé de JSON : {texte[:300]}")
    return json.loads(bloc.group(0))


def analyser_demande(message: str) -> dict:
    analyste = Agent(
        role="Analyste des demandes",
        goal="Comprendre la demande du directeur et en extraire toutes les informations utiles",
        backstory=(
            f"Tu es l'assistant administratif de {ENTREPRISE} à Nouakchott. Tu lis les demandes "
            "envoyées sur Telegram, en français ou en arabe, et tu repères le type de document "
            "(contrat, accord de confidentialité, devis ou facture), le destinataire, son e-mail, "
            "la durée, le montant en MRU et l'objet."
        ),
        llm=llm,
        allow_delegation=False,
        verbose=True,
    )
    controleur = Agent(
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

    t_analyse = Task(
        description=(
            f"Message du directeur : « {message} »\n\n"
            "Extrais : le type de document, le nom du destinataire, son e-mail, la durée, "
            "le montant (en MRU), l'objet et tout autre détail utile. Indique ce qui manque."
        ),
        expected_output="La liste des informations trouvées et la liste de celles qui manquent.",
        agent=analyste,
    )
    t_controle = Task(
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
        context=[t_analyse],
    )

    crew = Crew(
        agents=[analyste, controleur],
        tasks=[t_analyse, t_controle],
        process=Process.sequential,
        verbose=True,
    )
    resultat = crew.kickoff()
    return extraire_json(getattr(resultat, "raw", str(resultat)))


# ---------------------------------------------------------------------------
# Étape 2 : Rédacteur, avec les outils FillAI par MCP
# ---------------------------------------------------------------------------
def rediger_et_envoyer(d: dict) -> str:
    serveur = {
        "url": FILLAI_MCP_URL,
        "transport": "streamable-http",
        "headers": {"Authorization": f"Bearer {FILLAI_MCP_TOKEN}"},
    }
    with MCPServerAdapter(serveur) as outils:
        outils_utiles = [o for o in outils if "create_and_send_contract" in o.name] or list(outils)
        redacteur = Agent(
            role="Rédacteur de documents",
            goal="Générer le document avec FillAI et l'envoyer au destinataire pour signature",
            backstory=(
                f"Tu rédiges les documents officiels de {ENTREPRISE}. Tu utilises uniquement l'outil "
                "FillAI create_and_send_contract, qui génère le PDF et envoie l'e-mail de signature."
            ),
            tools=outils_utiles,
            llm=llm,
            allow_delegation=False,
            verbose=True,
        )
        t_redaction = Task(
            description=(
                "Appelle l'outil create_and_send_contract une seule fois avec exactement ces valeurs :\n"
                f"- template_type : {d['template_type']}\n"
                f"- prompt : {d['prompt']}\n"
                f"- signer_name : {d['signer_name']}\n"
                f"- signer_email : {d['signer_email']}\n"
                f"- message : Bonjour {d['signer_name']}, voici le document de {ENTREPRISE} à signer.\n"
                "Ensuite, donne le titre du document et le lien de signature (sign_url) renvoyés par l'outil."
            ),
            expected_output="Le titre du document et le lien de signature.",
            agent=redacteur,
        )
        resultat = Crew(agents=[redacteur], tasks=[t_redaction], verbose=True).kickoff()
        return getattr(resultat, "raw", str(resultat))


# ---------------------------------------------------------------------------
# Bot Telegram
# ---------------------------------------------------------------------------
def autorise(update: Update) -> bool:
    return update.effective_user is not None and update.effective_user.id in ALLOWED_USER_IDS


async def refuser(update: Update) -> None:
    await update.effective_message.reply_text(
        "⛔ Accès refusé.\n"
        f"Ton identifiant Telegram est : {update.effective_user.id}\n"
        "Ajoute-le dans le fichier .env (ALLOWED_USER_IDS) puis relance l'agent."
    )


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not autorise(update):
        await refuser(update)
        return
    await update.message.reply_text(
        f"👋 Bonjour ! Je suis l'assistant de {ENTREPRISE}.\n\n"
        "Exemple : « Fais un contrat de prestation d'un mois pour Ahmed, ahmed@gmail.com, "
        "50 000 MRU, développement d'un site web »"
    )


async def message_recu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not autorise(update):
        await refuser(update)
        return
    texte = update.message.text
    brouillon = context.user_data.pop("brouillon", None)
    if brouillon:
        texte = f"{brouillon}\nComplément : {texte}"

    await update.message.reply_text("🧠 L'Analyste et le Contrôleur étudient ta demande…")
    await context.bot.send_chat_action(update.effective_chat.id, ChatAction.TYPING)
    try:
        d = await asyncio.to_thread(analyser_demande, texte)
    except Exception as e:  # noqa: BLE001
        logging.exception("Analyse impossible")
        await update.message.reply_text(f"❌ Erreur pendant l'analyse : {e}")
        return

    if d.get("manquant"):
        context.user_data["brouillon"] = texte
        manque = "\n".join(f"• {m}" for m in d["manquant"])
        await update.message.reply_text(f"❓ Il me manque :\n{manque}\n\nEnvoie-moi ces informations.")
        return

    context.user_data["en_attente"] = d
    type_doc = TYPES.get(d.get("template_type"), d.get("template_type"))
    boutons = InlineKeyboardMarkup(
        [[InlineKeyboardButton("✅ Envoyer", callback_data="ok"),
          InlineKeyboardButton("❌ Annuler", callback_data="annuler")]]
    )
    await update.message.reply_text(
        f"📄 {type_doc} pour {d['signer_name']} ({d['signer_email']})\n\n{d.get('resume', '')}\n\n"
        "Je l'envoie pour signature ?",
        reply_markup=boutons,
    )


async def bouton(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    if not autorise(update):
        await refuser(update)
        return
    d = context.user_data.pop("en_attente", None)
    if query.data != "ok" or not d:
        await query.edit_message_text("Annulé. Rien n'a été envoyé.")
        return

    await query.edit_message_text("✍️ Le Rédacteur génère le document avec FillAI et l'envoie…")
    try:
        resultat = await asyncio.to_thread(rediger_et_envoyer, d)
    except Exception as e:  # noqa: BLE001
        logging.exception("Envoi impossible")
        await query.message.reply_text(f"❌ Erreur pendant l'envoi : {e}")
        return
    await query.message.reply_text(f"✅ Terminé !\n\n{resultat[:3500]}")


def main() -> None:
    if not ALLOWED_USER_IDS:
        logging.warning("ALLOWED_USER_IDS est vide : écris /start au bot pour connaître ton identifiant.")
    app = Application.builder().token(TELEGRAM_BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, message_recu))
    app.add_handler(CallbackQueryHandler(bouton))
    logging.info("Agent démarré. Écris à ton bot sur Telegram.")
    app.run_polling()


if __name__ == "__main__":
    main()
