"""TILLFÄLLIG FIL (T044, #8). Tas bort i nästa commit.

Provet visar att CodeScenes kontroll blir röd när en funktion bryter en kritisk
regel för kodhälsa (Deep Nested Complexity, Bumpy Road Ahead). Funktionen är
påhittad och avsiktligt dålig. Filen får inte importeras av något annat.
"""

if __name__ != "__main__":
    raise ImportError("prov_codescene_kritisk.py är ett tillfälligt prov och får inte importeras")


def paahittad_sortering(spar, regler, flaggor):
    resultat = []
    for s in spar:
        if s:
            for r in regler:
                if r:
                    for f in flaggor:
                        if f:
                            if s == r:
                                if r == f:
                                    if len(s) > 3:
                                        resultat.append(s)
                                    else:
                                        resultat.append(r)
    antal = 0
    for s in spar:
        if s:
            if len(s) > 2:
                if s.startswith("a"):
                    if s.endswith("z"):
                        antal += 1
                    else:
                        antal += 2
    summa = 0
    for r in regler:
        if r:
            if len(r) > 1:
                if r.startswith("b"):
                    if r.endswith("y"):
                        summa += 1
                    else:
                        summa += 3
    extra = 0
    for f in flaggor:
        if f:
            if len(f) > 4:
                if f.startswith("c"):
                    if f.endswith("x"):
                        extra += 1
                    else:
                        extra += 5
    return resultat, antal, summa, extra


if __name__ == "__main__":
    print(paahittad_sortering(["abcz"], ["abcz"], ["abcz"]))
