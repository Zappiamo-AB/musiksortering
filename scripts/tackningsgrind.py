"""Täckningsgrinden: den totala täckningen jämförs med baslinjen (beslut R8).

Grinden räknar fram totalen för nivåerna i `grindens_nivaer` (`config/grindar.json`) med
`tackning.py` och jämför den med `config/tackning-baslinje.json` med en decimal. Är totalen
lägre fallerar grinden och skriver båda värdena. Är den högre skriver grinden det, men ändrar
aldrig baslinjen själv. Saknas data för en nivå fallerar grinden med ett tydligt fel i stället
för att jämföra en för låg siffra.

Grinden prövar också kraven i nyckeln `krav` (R9 punkt 7): varje fil som ett krav gäller ska ha
minst kravets andel av grenarna körda med grindens nivåer tillsammans, annars fallerar grinden
och nämner filen. Kraven jämförs exakt, utan avrundning, och inte med baslinjen.

    python3 scripts/tackningsgrind.py [--rot KATALOG] [--data KATALOG]
"""

# Grindarna körs med `python3` först i PATH, Python 3.12 eller nyare (R9 punkt 9).
from __future__ import annotations

import sys

from tackning import BASLINJEN, Andelen, Tackningen, las_baslinjen, tackningen, tolken

UPPDATERA = "Uppdatera baslinjen med `make tackningsbaslinje` och motivera ändringen i PR:en."


def _som_text(procent: float) -> str:
    return f"{procent:.1f} %".replace(".", ",")


def jamfor(total: Andelen, baslinjen: float) -> tuple[bool, str]:
    """Om grinden lyckas, och meningen som säger hur totalen står sig mot baslinjen."""
    varden = f"den totala täckningen är {total.text()} (baslinjen {_som_text(baslinjen)})"
    if total.procent < baslinjen:
        return False, f"Försämring: {varden}. Skriv tester för koden som inte körs."
    if total.procent > baslinjen:
        return True, f"Bättre: {varden}. {UPPDATERA}"
    return True, f"Täckningsgrinden: {varden}, som förut."


def brister_mot_kraven(underlaget: Tackningen) -> list[str]:
    """En mening per fil som inte når ett krav i nyckeln `krav`."""
    installningen = underlaget.installningen
    grenarna = underlaget.grenarnas_andelar(installningen.grindens_nivaer)
    return [
        f"Kravet nås inte: {fil} har {andel.text()} av grenarna körda "
        f"({andel.korda} av {andel.alla}), kravet är {_som_text(kravet.grenar)}. "
        "Skriv tester för grenarna som inte körs."
        for kravet in installningen.krav
        for fil, andel in grenarna.items()
        if kravet.galler(fil) and not kravet.nas_av(andel)
    ]


def main() -> None:
    args = tolken("Jämför den totala täckningen med baslinjen (beslut R8).").parse_args()
    baslinjen = las_baslinjen(args.rot).get("total")
    if not isinstance(baslinjen, (int, float)):
        raise SystemExit(f"{BASLINJEN} saknar totalen. Skriv den med make tackningsbaslinje.")
    underlaget = tackningen(args)
    lyckas, meningen = jamfor(underlaget.grindens_total(), float(baslinjen))
    brister = brister_mot_kraven(underlaget)
    print("\n".join([meningen, *brister]))
    sys.exit(0 if lyckas and not brister else 1)


if __name__ == "__main__":
    main()
