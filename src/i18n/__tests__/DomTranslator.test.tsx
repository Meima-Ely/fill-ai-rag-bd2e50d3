import { describe, it, expect } from "vitest";
import { render, act } from "@testing-library/react";
import { useState } from "react";
import { DomTranslator } from "../DomTranslator";

function Demo({ ar, busy }: { ar: boolean; busy: boolean }) {
  return (
    <div>
      <DomTranslator active={ar} />
      <h1>Téléverser & Remplir</h1>
      <p>
        Étape {2} <span>Analyser</span>
      </p>
      <input placeholder="Rechercher" />
      <button>{busy ? "Génération…" : "Générer un PDF à remplir"}</button>
      <span data-testid="unknown">Texte inconnu</span>
    </div>
  );
}

describe("DomTranslator", () => {
  it("traduit, suit les changements et revient au français", async () => {
    const { container, rerender } = render(<Demo ar={false} busy={false} />);
    expect(container.querySelector("h1")!.textContent).toBe("Téléverser & Remplir");

    rerender(<Demo ar={true} busy={false} />);
    expect(container.querySelector("h1")!.textContent).toBe("رفع وتعبئة");
    expect(container.querySelector("p")!.textContent).toContain("الخطوة");
    expect(container.querySelector("input")!.getAttribute("placeholder")).toBe("بحث");
    expect(container.querySelector("button")!.textContent).toBe("إنشاء PDF قابل للتعبئة");
    expect(container.querySelector("[data-testid=unknown]")!.textContent).toBe("Texte inconnu");

    // React change le texte pendant que l'arabe est actif
    await act(async () => { rerender(<Demo ar={true} busy={true} />); });
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector("button")!.textContent).toBe("جارٍ الإنشاء…");

    // Retour au français
    rerender(<Demo ar={false} busy={true} />);
    expect(container.querySelector("button")!.textContent).toBe("Génération…");
    expect(container.querySelector("h1")!.textContent).toBe("Téléverser & Remplir");
    expect(container.querySelector("input")!.getAttribute("placeholder")).toBe("Rechercher");
  });
});
