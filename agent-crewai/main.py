"""
Assistant Telegram multi-agents (CrewAI) pour FillAI.

  agents/analyste.py    -> Agent 1 : comprend la demande
  agents/controleur.py  -> Agent 2 : vérifie et prépare le résumé
  agents/redacteur.py   -> Agent 3 : génère et envoie le document via MCP FillAI

Lancement : python main.py   (les réflexions des agents s'affichent dans le terminal)
"""
import asyncio
import logging
import re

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

TYPES = {
    "fr": {"contract": "Contrat", "nda": "Accord de confidentialité", "quote": "Devis", "invoice": "Facture"},
    "ar": {"contract": "عقد", "nda": "اتفاقية عدم إفصاح", "quote": "عرض سعر", "invoice": "فاتورة"},
}

# Textes du bot en français et en arabe (la langue suit celle du message du directeur)
TXT = {
    "fr": {
        "etude": "Analyse de votre demande en cours…",
        "err_analyse": "Une erreur est survenue pendant l'analyse : {e}",
        "manque": "Il manque les informations suivantes :\n{liste}\n\nMerci de me les envoyer.",
        "resume": "{type} pour {nom} ({email})\n{resume}\n\nEnvoyer pour signature ?",
        "ok": "Envoyer pour signature", "annuler": "Annuler",
        "annule": "Demande annulée. Aucun document n'a été envoyé.",
        "redaction": "Préparation du document et envoi en cours…",
        "err_envoi": "Une erreur est survenue pendant l'envoi : {e}",
        "fini": "Le document a été envoyé à {email} pour signature.\n\nLien de signature :\n{url}",
        "fini_brut": "Envoi terminé.\n\n{res}",
        "reference": "\n\nRédigé à partir du modèle de la base de connaissances : {noms}",
    },
    "ar": {
        "etude": "جارٍ دراسة طلبك…",
        "err_analyse": "حدث خطأ أثناء تحليل الطلب: {e}",
        "manque": "تنقصني المعلومات التالية:\n{liste}\n\nيُرجى إرسالها لإكمال الطلب.",
        "resume": "{type} لـ {nom} ({email})\n{resume}\n\nإرسال للتوقيع؟",
        "ok": "إرسال للتوقيع", "annuler": "إلغاء",
        "annule": "تم إلغاء الطلب، ولم يُرسل أي مستند.",
        "redaction": "جارٍ إعداد المستند وإرساله…",
        "err_envoi": "حدث خطأ أثناء الإرسال: {e}",
        "fini": "تم إرسال المستند إلى {email} للتوقيع.\n\nرابط التوقيع:\n{url}",
        "fini_brut": "تم الإرسال.\n\n{res}",
        "reference": "\n\nتمت الصياغة بالاعتماد على النموذج المرجعي من قاعدة المعرفة: {noms}",
    },
}

ARABE = re.compile(r"[\u0600-\u06FF]")
REFERENCES = re.compile(r"REFERENCES\s*:\s*(.+)")
LIEN_SIGNATURE = re.compile(r"https?://[^\s)\]>\"']+/sign/[A-Za-z0-9]+")


def langue_de(texte: str) -> str:
    return "ar" if ARABE.search(texte or "") else "fr"


def analyser_demande(message: str, lang: str = "fr") -> dict:
    """Étape 1 : l'Analyste puis le Contrôleur travaillent l'un après l'autre."""
    analyste = creer_analyste()
    controleur = creer_controleur()
    t_analyse = tache_analyse(analyste, message, lang)
    t_controle = tache_controle(controleur, t_analyse, lang)
    crew = Crew(
        agents=[analyste, controleur],
        tasks=[t_analyse, t_controle],
        process=Process.sequential,
        verbose=True,
    )
    resultat = crew.kickoff()
    return lire_json(getattr(resultat, "raw", str(resultat)))


def _court(texte: str, limite: int = 110) -> str:
    texte = re.sub(r"\s+", " ", texte or "").strip()
    premiere = re.split(r"(?<=[.!؟?])\s", texte)[0]
    return premiere if len(premiere) <= limite else premiere[:limite].rsplit(" ", 1)[0] + "…"


def resume_dans_la_langue(d: dict, lang: str) -> str:
    """Une seule ligne courte (objet · montant · durée), toujours dans la langue du message."""
    bon = (lambda s: bool(ARABE.search(s))) if lang == "ar" else (lambda s: bool(s))
    ligne = " · ".join(str(d.get(k) or "").strip() for k in ("objet", "montant", "duree") if str(d.get(k) or "").strip())
    if ligne and bon(ligne):
        return ligne
    resume = d.get("resume", "") or ""
    if bon(resume):
        return _court(resume)
    prompt = re.sub(r"\s*يكمل[^.]*قبل التوقيع\.?", "", d.get("prompt", "") or "")
    if bon(prompt):
        return _court(prompt)
    return _court(resume)


# ---------------------------------------------------------------------------
# Bot Telegram
# ---------------------------------------------------------------------------
def autorise(update: Update) -> bool:
    return update.effective_user is not None and update.effective_user.id in ALLOWED_USER_IDS


async def refuser(update: Update) -> None:
    await update.effective_message.reply_text(
        "Accès refusé.\n"
        f"Ton identifiant Telegram est : {update.effective_user.id}\n"
        "Ajoute-le dans le fichier .env (ALLOWED_USER_IDS) puis relance l'agent."
    )


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not autorise(update):
        await refuser(update)
        return
    await update.message.reply_text(
        f"Bonjour, je suis l'assistant de {ENTREPRISE}.\n"
        "مرحبًا، أنا المساعد الذكي. اكتب طلبك بالعربية أو بالفرنسية.\n\n"
        "Exemple : « Fais un contrat de prestation d'un mois pour Ahmed, ahmed@gmail.com, "
        "50 000 MRU, développement d'un site web »\n"
        "مثال: «عقد مقاولة لترميم فيلا في حي النرجس، 85,000 ريال، 60 يومًا، للعميل أحمد، ahmed@gmail.com»"
    )


async def message_recu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not autorise(update):
        await refuser(update)
        return
    texte = update.message.text
    brouillon = context.user_data.pop("brouillon", None)
    if brouillon:
        texte = f"{brouillon}\nComplément : {texte}"
    lang = langue_de(texte)
    t = TXT[lang]

    await update.message.reply_text(t["etude"])
    await context.bot.send_chat_action(update.effective_chat.id, ChatAction.TYPING)
    try:
        d = await asyncio.to_thread(analyser_demande, texte, lang)
    except Exception as e:  # noqa: BLE001
        logging.exception("Analyse impossible")
        await update.message.reply_text(t["err_analyse"].format(e=e))
        return

    if d.get("manquant"):
        context.user_data["brouillon"] = texte
        manque = "\n".join(f"• {m}" for m in d["manquant"])
        await update.message.reply_text(t["manque"].format(liste=manque))
        return

    d["langue"] = lang
    d["resume"] = resume_dans_la_langue(d, lang)
    context.user_data["en_attente"] = d
    type_doc = TYPES[lang].get(d.get("template_type"), d.get("template_type"))
    boutons = InlineKeyboardMarkup(
        [[InlineKeyboardButton(t["ok"], callback_data="ok"),
          InlineKeyboardButton(t["annuler"], callback_data="annuler")]]
    )
    await update.message.reply_text(
        t["resume"].format(type=type_doc, nom=d["signer_name"], email=d["signer_email"], resume=d.get("resume", "")),
        reply_markup=boutons,
    )


async def bouton(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    if not autorise(update):
        await refuser(update)
        return
    d = context.user_data.pop("en_attente", None)
    t = TXT[(d or {}).get("langue", "fr")]
    if query.data != "ok" or not d:
        await query.edit_message_text(t["annule"])
        return

    await query.edit_message_text(t["redaction"])
    try:
        resultat = await asyncio.to_thread(rediger_et_envoyer, d)
    except Exception as e:  # noqa: BLE001
        logging.exception("Envoi impossible")
        await query.message.reply_text(t["err_envoi"].format(e=e))
        return
    lien = LIEN_SIGNATURE.search(resultat or "")
    refs = REFERENCES.search(resultat or "")
    if lien:
        # Le lien peut aussi être transféré au client par WhatsApp
        texte = t["fini"].format(email=d["signer_email"], url=lien.group(0))
        if refs and refs.group(1).strip():
            noms = "، ".join(n.strip() for n in refs.group(1).split("|") if n.strip())
            texte += t["reference"].format(noms=noms)
        await query.message.reply_text(texte)
    else:
        await query.message.reply_text(t["fini_brut"].format(res=(resultat or "")[:3500]))


def main() -> None:
    if not ALLOWED_USER_IDS:
        logging.warning("ALLOWED_USER_IDS est vide : écris /start au bot pour connaître ton identifiant.")
    # Délais plus longs : une connexion lente ne fait plus planter l'agent
    app = (
        Application.builder()
        .token(TELEGRAM_BOT_TOKEN)
        .connect_timeout(30).read_timeout(30).write_timeout(30)
        .get_updates_connect_timeout(30).get_updates_read_timeout(40)
        .build()
    )
    app.add_handler(CommandHandler("start", start))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, message_recu))
    app.add_handler(CallbackQueryHandler(bouton))
    logging.info("Agent démarré. Écris à ton bot sur Telegram.")
    # Si internet coupe au démarrage, l'agent réessaie au lieu de s'arrêter
    app.run_polling(bootstrap_retries=-1)


if __name__ == "__main__":
    main()
