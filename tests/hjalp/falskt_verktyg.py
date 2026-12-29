"""Påhittade `docker`, `gcloud` och `tofu` med registret i en JSON-fil, utan nät.

    python3 falskt_verktyg.py <tillståndet.json> docker|gcloud|tofu [argument ...]

`arbetsflode.py` lägger dem först i PATH när ett jobb i arbetsflödet körs i ett prov. De kan det
som driftsättningen behöver för containern (R24 punkt 5 och 6 i specs/002-sortering/research/):

- `docker build` och `docker buildx build` med `--tag`, `save`, `load`, `tag`, `push`, `pull`,
  `inspect`, `manifest inspect`, `buildx imagetools inspect`, `login` och `logout`, också som
  `docker image <kommando>`
- `docker buildx imagetools create` med `--tag`, `--prefer-index` och en källa, med tagg eller
  digest
- `gcloud auth configure-docker` och `gcloud auth print-access-token`
- alla kommandon i `tofu`, som bara antecknas med sina variabler

Allt annat fallerar. Registret kräver en inloggning, och en tagg som inte finns ger slutkod 1.
Med `registerfel` i tillståndet fallerar varje läsning ur registret med den texten, före eller efter
uppladdningen av bilden (`fore`, `efter`), eller varje `imagetools create` (`flytt`). `{bild}` och
`{projekt}` i texten fylls i, som i felen från Google.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import os
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any, NoReturn

FLAGGOR_MED_VARDE = {
    *("-t", "--tag", "-f", "--file", "-o", "--output", "-i", "--input", "--format"),
    *("-u", "--username", "-p", "--password", "--platform"),
}
MANIFESTET = {"schemaVersion": 2, "mediaType": "application/vnd.oci.image.manifest.v1+json"}

Tillstand = dict[str, Any]


def _fallera(text: str) -> NoReturn:
    raise SystemExit(f"ERROR: {text}")


class Argumenten:
    """Flaggorna med sina värden och orden, till exempel `-o fil`, `--output=fil` och en bild."""

    def __init__(self, argument: list[str]) -> None:
        self.flaggor: list[tuple[str, str]] = []
        self.orden: list[str] = []
        kvar = list(argument)
        while kvar:
            self._ta_nasta(kvar)

    def _ta_nasta(self, kvar: list[str]) -> None:
        ordet = kvar.pop(0)
        namn, likhetstecknet, varde = ordet.partition("=")
        if not ordet.startswith("-"):
            self.orden.append(ordet)
        elif likhetstecknet or namn not in FLAGGOR_MED_VARDE:
            self.flaggor.append((namn, varde))
        else:
            self.flaggor.append((namn, kvar.pop(0)))

    def vardena(self, *namnen: str) -> list[str]:
        return [varde for namn, varde in self.flaggor if namn in namnen]

    def vardet(self, *namnen: str) -> str:
        return next(iter(self.vardena(*namnen)), "")

    def bilden(self) -> str:
        """Det sista ordet som en bild med tagg."""
        return _med_tagg(self.orden[-1]) if self.orden else _fallera("ingen bild angavs")


def _med_tagg(bild: str) -> str:
    return bild if ":" in bild.rsplit("/", 1)[-1] else f"{bild}:latest"


def _utan_tagg(bild: str) -> str:
    return _med_tagg(bild).rsplit(":", 1)[0]


# --- docker ------------------------------------------------------------------------------


def _bygg(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    tillstandet["byggen"] += 1
    for tagg in argumenten.vardena("-t", "--tag"):
        tillstandet["lokala"][_med_tagg(tagg)] = f"bygge-{tillstandet['byggen']}"


def _lokal(tillstandet: Tillstand, bild: str) -> str:
    return tillstandet["lokala"].get(bild) or _fallera(f"No such image: {bild}")


def _digesten(innehallet: str) -> str:
    return f"sha256:{hashlib.sha256(innehallet.encode()).hexdigest()}"


def _versionen(tillstandet: Tillstand, bild: str) -> dict[str, str] | None:
    """Versionen i registret med taggen (`<namn>:<tagg>`) eller med digesten (`<namn>@sha256:…`)."""
    namn, _, digest = bild.partition("@")
    if not digest:
        return tillstandet["registret"].get(bild)
    traffar = [
        versionen
        for taggad, versionen in tillstandet["registret"].items()
        if _utan_tagg(taggad) == namn and versionen["digest"] == digest
    ]
    return next(iter(traffar), None)


def _i_registret(tillstandet: Tillstand, bild: str) -> dict[str, str]:
    if not tillstandet["inloggad"]:
        _fallera(f"{bild}: denied: Unauthenticated request")
    laget = "efter" if bild in tillstandet["uppladdade"] else "fore"
    felet = tillstandet["registerfel"].get(laget)
    if felet:
        _fallera(felet.format(bild=bild, projekt=bild.split("/")[1]))
    return _versionen(tillstandet, bild) or _fallera(f"{bild}: not found")


def _spara(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    bilderna = {_med_tagg(bild): _lokal(tillstandet, _med_tagg(bild)) for bild in argumenten.orden}
    utdata = argumenten.vardet("-o", "--output") or "/dev/stdout"
    Path(utdata).write_text(json.dumps(bilderna), encoding="utf-8")


def _ladda(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    fil = argumenten.vardet("-i", "--input")
    innehall = Path(fil).read_bytes() if fil else sys.stdin.buffer.read()
    packat = innehall.startswith(b"\x1f\x8b")
    bilderna = json.loads(gzip.decompress(innehall) if packat else innehall)
    tillstandet["lokala"].update(bilderna)
    print("\n".join(f"Loaded image: {bild}" for bild in bilderna))


def _tagga(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    kallan, malet = argumenten.orden
    tillstandet["lokala"][_med_tagg(malet)] = _lokal(tillstandet, _med_tagg(kallan))


def _ladda_upp(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    bild = argumenten.bilden()
    bygget = _lokal(tillstandet, bild)
    if not tillstandet["inloggad"]:
        _fallera(f"{bild}: denied: Unauthenticated request")
    digest = _digesten(f"{_utan_tagg(bild)} {bygget}")
    tillstandet["registret"][bild] = {"bygget": bygget, "digest": digest}
    tillstandet["uppladdade"].append(bild)
    tillstandet["digester"][_utan_tagg(bild)] = digest
    print(f"{bild.rsplit(':', 1)[1]}: digest: {digest} size: 1234")


def _hamta(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    bild = argumenten.bilden()
    i_registret = _i_registret(tillstandet, bild)
    tillstandet["lokala"][bild] = i_registret["bygget"]
    tillstandet["digester"][_utan_tagg(bild)] = i_registret["digest"]
    print(f"Digest: {i_registret['digest']}")


def _granska_lokal(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    bild = argumenten.bilden()
    bygget = _lokal(tillstandet, bild)
    digest = tillstandet["digester"].get(_utan_tagg(bild))
    digesterna = [f"{_utan_tagg(bild)}@{digest}"] if digest else []
    formatet = argumenten.vardet("-f", "--format")
    if "RepoDigests" not in formatet:
        print(json.dumps([{"Id": bygget, "RepoTags": [bild], "RepoDigests": digesterna}]))
    elif "json" in formatet:
        print(json.dumps(digesterna))
    else:
        print(digesterna[0] if digesterna else _fallera("index out of range: 0"))


def _granska_manifestet(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    _i_registret(tillstandet, argumenten.bilden())
    print(json.dumps(MANIFESTET))


def _granska_i_registret(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    digest = _i_registret(tillstandet, argumenten.bilden())["digest"]
    formatet = argumenten.vardet("--format")
    if not formatet:
        print(f"Name:      {argumenten.bilden()}\nDigest:    {digest}")
    elif "json" in formatet:
        print(json.dumps({**MANIFESTET, "digest": digest}))
    else:
        print(digest)


def _flytta_taggen(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    """Ger en version i registret en tagg till. Utan `--prefer-index=false` får den ett nytt index.

    Docker lägger som förval en ensam bild i ett index, som har en annan digest än bilden.
    """
    okanda = {namn for namn, _ in argumenten.flaggor} - {"-t", "--tag", "--prefer-index"}
    if okanda or len(argumenten.orden) != 1:
        _fallera(f"det falska verktyget kan inte imagetools create med {sorted(okanda)}")
    versionen = _i_registret(tillstandet, argumenten.bilden())
    felet = tillstandet["registerfel"].get("flytt")
    for malet in map(_med_tagg, argumenten.vardena("-t", "--tag")):
        if felet:
            _fallera(felet.format(bild=malet, projekt=malet.split("/")[1]))
        behalls = argumenten.vardet("--prefer-index") == "false"
        digest = versionen["digest"] if behalls else _digesten(f"index {versionen['digest']}")
        tillstandet["registret"][malet] = {**versionen, "digest": digest}


def _logga_in(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    tillstandet["inloggad"] = True


def _logga_ut(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    tillstandet["inloggad"] = False


# --- gcloud och tofu -----------------------------------------------------------------------


def _skriv_token(tillstandet: Tillstand, argumenten: Argumenten) -> None:
    print("pahittad-token")


def _variabeln(ordet: str) -> tuple[str, str]:
    """`projekt=x`, `-var=projekt=x` och `TF_VAR_projekt=x` ger alla `("projekt", "x")`."""
    namn, _, varde = ordet.removeprefix("-var=").removeprefix("TF_VAR_").partition("=")
    return namn, varde


def _anteckna_tofu(tillstandet: Tillstand, argument: list[str]) -> None:
    ur_miljon = [f"{namn}={v}" for namn, v in os.environ.items() if namn.startswith("TF_VAR_")]
    ihop = [ordet for ordet in argument if ordet.startswith("-var=")]
    isar = [argument[i + 1] for i, ordet in enumerate(argument[:-1]) if ordet == "-var"]
    kommandot = next((ordet for ordet in argument if not ordet.startswith("-")), "")
    variablerna = dict(map(_variabeln, [*ur_miljon, *ihop, *isar]))
    tillstandet["tofu"].append({"kommando": kommandot, "variabler": variablerna})


KOMMANDONA: dict[tuple[str, ...], Callable[[Tillstand, Argumenten], None]] = {
    ("docker", "build"): _bygg,
    ("docker", "buildx", "build"): _bygg,
    ("docker", "buildx", "imagetools", "create"): _flytta_taggen,
    ("docker", "buildx", "imagetools", "inspect"): _granska_i_registret,
    ("docker", "manifest", "inspect"): _granska_manifestet,
    ("docker", "save"): _spara,
    ("docker", "load"): _ladda,
    ("docker", "tag"): _tagga,
    ("docker", "push"): _ladda_upp,
    ("docker", "pull"): _hamta,
    ("docker", "inspect"): _granska_lokal,
    ("docker", "login"): _logga_in,
    ("docker", "logout"): _logga_ut,
    ("gcloud", "auth", "configure-docker"): _logga_in,
    ("gcloud", "auth", "print-access-token"): _skriv_token,
}


def _kor(tillstandet: Tillstand, orden: list[str]) -> None:
    if orden[0] == "tofu":
        return _anteckna_tofu(tillstandet, orden[1:])
    if orden[:2] == ["docker", "image"]:
        orden = ["docker", *orden[2:]]
    for namnet, kommandot in KOMMANDONA.items():
        if tuple(orden[: len(namnet)]) == namnet:
            return kommandot(tillstandet, Argumenten(orden[len(namnet) :]))
    return _fallera(f"det falska verktyget kan inte `{' '.join(orden[:3])}`")


def main() -> None:
    fil = Path(sys.argv[1])
    tillstandet = json.loads(fil.read_text(encoding="utf-8"))
    _kor(tillstandet, sys.argv[2:])
    fil.write_text(json.dumps(tillstandet, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
