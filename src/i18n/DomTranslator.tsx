import { useEffect } from "react";
import { AR_UI } from "./ar-ui";

// Traduit l'interface à l'écran (textes et attributs) avec le dictionnaire AR_UI.
// Les textes affichés par React restent en français dans le code : quand l'arabe est activé,
// chaque texte connu est remplacé à l'écran, et remis en français quand on revient.

type Rec = { orig: string; out: string };

const textRec = new WeakMap<Text, Rec>();
// Contenu jamais traduit (le placeholder d'un TEXTAREA l'est quand même)
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "NOSCRIPT"]);
const ATTRS = ["placeholder", "title", "aria-label"];

function translate(s: string): string | null {
  const key = s.replace(/\s+/g, " ").trim();
  if (!key) return null;
  const hit = AR_UI[key];
  if (!hit) return null;
  const lead = s.match(/^\s*/)?.[0] ?? "";
  const trail = s.match(/\s*$/)?.[0] ?? "";
  return lead + hit + trail;
}

function isSkipped(el: Element | null, forText = true): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (e.hasAttribute("data-no-translate")) return true;
    if (forText && (SKIP_TAGS.has(e.tagName) || (e as HTMLElement).isContentEditable)) return true;
  }
  return false;
}

function doText(t: Text) {
  const cur = t.nodeValue ?? "";
  const rec = textRec.get(t);
  if (rec && cur === rec.out) return; // déjà traduit par nous
  const out = translate(cur);
  if (out == null) {
    textRec.delete(t);
    return;
  }
  textRec.set(t, { orig: cur, out });
  t.nodeValue = out;
}

function doAttrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v == null) continue;
    if (el.getAttribute(`data-i18n-${a}-out`) === v) continue;
    const out = translate(v);
    if (out == null) continue;
    el.setAttribute(`data-i18n-${a}-orig`, v);
    el.setAttribute(`data-i18n-${a}-out`, out);
    el.setAttribute(a, out);
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (!isSkipped(root.parentElement)) doText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (isSkipped(el, false)) return;
  doAttrs(el);
  if (isSkipped(el)) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === Node.ELEMENT_NODE) {
        const e = n as Element;
        if (e.hasAttribute("data-no-translate")) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(e.tagName)) {
          doAttrs(e); // placeholder / title, mais pas le contenu
          return NodeFilter.FILTER_REJECT;
        }
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
    else doAttrs(n as Element);
  }
}

function revert(root: Element) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n as Text;
    const rec = textRec.get(t);
    if (rec && t.nodeValue === rec.out) t.nodeValue = rec.orig;
    textRec.delete(t);
  }
  for (const a of ATTRS) {
    root.querySelectorAll(`[data-i18n-${a}-orig]`).forEach((el) => {
      const orig = el.getAttribute(`data-i18n-${a}-orig`);
      if (orig != null && el.getAttribute(a) === el.getAttribute(`data-i18n-${a}-out`)) el.setAttribute(a, orig);
      el.removeAttribute(`data-i18n-${a}-orig`);
      el.removeAttribute(`data-i18n-${a}-out`);
    });
  }
}

export function DomTranslator({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return;
    const root = document.body;
    walk(root);
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "characterData") {
          const t = m.target as Text;
          if (!isSkipped(t.parentElement)) doText(t);
        } else if (m.type === "attributes") {
          const el = m.target as Element;
          if (!isSkipped(el, false)) doAttrs(el);
        } else {
          m.addedNodes.forEach((n) => walk(n));
        }
      }
    });
    obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => {
      obs.disconnect();
      revert(root);
    };
  }, [active]);
  return null;
}
