"""
Assistant Telegram multi-agents (CrewAI) pour FillAI.

  agents/analyste.py    -> Agent 1 : comprend la demande
  agents/controleur.py  -> Agent 2 : vérifie et prépare le résumé
  agents/redacteur.py   -> Agent 3 : génère et envoie le document via MCP FillAI

Lancement : python main.py   (les réflexions des agents s'affichent dans le terminal)
"""
import asyncio
import logging

from crewai import Crew, Process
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

from agents.analyste import creer_analyste, tache_analyse
from agents.controleur import creer_controleur, lire_json, tache_controle
from agents.redacteur import rediger_et_envoyer
from config import ALLOWED_USER_IDS, ENTREPRISE, TELEGRAM_BOT_TOKEN

logging.basicConfig(format="%(asctime)s %(levelname)s %(message)s", level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)

TYPES = {"contract": "Contrat", "nda": "Accord de confidentialité", "quote": "Devis", "invoice": "Facture"}


def analyser_demande(message: str) -> dict:
    """Étape 1 : l'Analyste puis le Contrôleur travaillent l'un après l'autre."""
    analyste = creer_analyste()
    controleur = creer_controleur()
    t_analyse = tache_analyse(analyste, message)
    t_controle = tache_controle(controleur, t_analyse)
    crew = Crew(
        agents=[analyste, controleur],
        tasks=[t_analyse, t_controle],
        process=Process.sequential,
        verbose=True,
    )
    resultat = crew.kickoff()
    return lire_json(getattr(resultat, "raw", str(resultat)))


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
