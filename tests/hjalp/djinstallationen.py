"""En tillfällig Mac för proven av `installera.sh` (T237, R25 punkt 8).

`curl` och `uname` är påhittade och ligger först i PATH, så att proven går utan nät och på Linux.
`curl` antecknar adressen och svarar med filerna i `falska/`: uv:s installationsskript för astral.sh
och arkivet med grenen `main` för GitHub. `uv` är det som `genreverktyget.py` har.
"""

from __future__ import annotations

import io
import subprocess
import tarfile
from dataclasses import dataclass
from pathlib import Path

from genreverktyget import FALSKT_UV, KATALOGEN, VERKTYGET, kor, uvs_argument

SKRIPTET = VERKTYGET / "installera.sh"
# Så ligger filerna i GitHubs arkiv av grenen main.
I_ARKIVET = f"musiksortering-main/{KATALOGEN}"
SYSTEMETS_PATH = "/usr/bin:/bin"
# Sekunder för ett kommando. Inget av dem väntar på något utanför datorn.
GRANSEN = 20

# `uv sync` fallerar när verktygets paket inte går att hämta.
UV_UTAN_PAKET = 'if [ "$1" = sync ] && [ -f "$FALSKA/utan_paket" ]; then exit 1; fi\n'
FALSKT_UNAME = '#!/bin/sh\ncat "$FALSKA/system"\n'
FALSK_CURL = """#!/bin/sh
filen=
while [ $# -gt 0 ]; do
    case "$1" in
        http://*|https://*) adressen=$1 ;;
        --output|-o|-[!-]*o) filen=$2; shift ;;
    esac
    shift
done
echo "$adressen" >>"$FALSKA/hamtat"
case "$adressen" in
    https://astral.sh/*) svaret="$FALSKA/uv.sh" ;;
    https://*github*) svaret="$FALSKA/main.tar.gz" ;;
    *) exit 6 ;;
esac
[ -f "$svaret" ] || exit 6
if [ -n "$filen" ]; then cat "$svaret" >"$filen"; else cat "$svaret"; fi
if [ -f "$FALSKA/avbrott" ]; then exit 18; fi
"""
# Som uv:s eget skript: ändrar skalets inställningar när det inte har fått veta något annat.
UVS_SKRIPT = """#!/bin/sh
katalogen=${UV_INSTALL_DIR:-$HOME/.local/bin}
mkdir -p "$katalogen"
cp "$FALSKA/uv" "$katalogen/uv"
chmod +x "$katalogen/uv"
if [ -z "${UV_NO_MODIFY_PATH:-}" ]; then echo "# uv" >>"$HOME/.profile"; fi
"""


def verktygets_filer() -> list[str]:
    """Det som ska installeras: programmets moduler, låsningen och licensen."""
    modulerna = sorted(fil.name for fil in VERKTYGET.glob("*.py"))
    return [*modulerna, "pyproject.toml", "uv.lock", "COPYING"]


def innehallet(version: str) -> dict[str, str]:
    """Verktygets filer i en påhittad version."""
    return {namn: f"{namn} {version}\n" for namn in verktygets_filer()}


def _skriv_program(filen: Path, innehall: str) -> None:
    filen.parent.mkdir(parents=True, exist_ok=True)
    filen.write_text(innehall, encoding="utf-8")
    filen.chmod(0o755)


def skriv_programmen(katalogen: Path) -> None:
    """De påhittade programmen. Proven delar på dem, eftersom macOS granskar varje nytt program."""
    _skriv_program(katalogen / "curl", FALSK_CURL)
    _skriv_program(katalogen / "uname", FALSKT_UNAME)
    _skriv_program(katalogen / "uv", FALSKT_UV + UV_UTAN_PAKET)


def _lagg_i(arkivet: tarfile.TarFile, namn: str, text: str) -> None:
    data = text.encode()
    posten = tarfile.TarInfo(f"{I_ARKIVET}/{namn}")
    posten.size = len(data)
    arkivet.addfile(posten, io.BytesIO(data))


@dataclass(frozen=True)
class Natet:
    """Det som den påhittade `curl` svarar med."""

    falska: Path

    @property
    def arkivet(self) -> Path:
        return self.falska / "main.tar.gz"

    def publicera(self, filerna: dict[str, str]) -> None:
        with tarfile.open(self.arkivet, "w:gz") as arkivet:
            for namn, text in filerna.items():
                _lagg_i(arkivet, namn, text)

    def saknas(self) -> None:
        self.arkivet.unlink()

    def bryts_halvvags(self) -> None:
        data = self.arkivet.read_bytes()
        self.arkivet.write_bytes(data[: len(data) // 2])
        (self.falska / "avbrott").touch()

    def svarar_med_en_webbsida(self) -> None:
        self.arkivet.write_text("<html>Logga in på nätet</html>\n", encoding="utf-8")

    def saknar_programmet(self) -> None:
        self._publicera_utan("genreredigerare.py")

    def saknar_lasningen(self) -> None:
        self._publicera_utan("uv.lock")

    def _publicera_utan(self, namn: str) -> None:
        filerna = innehallet("ofullständig")
        del filerna[namn]
        self.publicera(filerna)

    def hamtat(self) -> list[str]:
        """Adresserna som har hämtats, i ordning."""
        loggen = self.falska / "hamtat"
        return loggen.read_text(encoding="utf-8").splitlines() if loggen.exists() else []


@dataclass(frozen=True)
class Macen:
    """Hemkatalogen, det påhittade nätet och programmen i PATH."""

    rot: Path
    programmen: Path

    @property
    def hem(self) -> Path:
        return self.rot / "hem"

    @property
    def natet(self) -> Natet:
        return Natet(self.rot / "falska")

    @property
    def verktyget(self) -> Path:
        return self.hem / ".local/share/genreredigerare"

    @property
    def ikonen(self) -> Path:
        return self.hem / "Desktop/Genreredigeraren.command"

    @property
    def miljon(self) -> dict[str, str]:
        return {
            "HOME": str(self.hem),
            "PATH": f"{self.rot / 'program'}:{SYSTEMETS_PATH}",
            "TMPDIR": str(self.rot / "tmp"),
            "LC_ALL": "C.UTF-8",
            "FALSKA": str(self.natet.falska),
            "FALSK_LOGG": str(self.rot / "logg"),
        }

    def forbered(self) -> None:
        for katalog in ("hem/Desktop", "falska", "tmp"):
            (self.rot / katalog).mkdir(parents=True)
        self._lanka("curl", self.rot / "program")
        self._lanka("uname", self.rot / "program")
        self._lanka("uv", self.natet.falska)
        _skriv_program(self.natet.falska / "uv.sh", UVS_SKRIPT)
        self.byt_system("Darwin")
        self.natet.publicera(innehallet("1"))

    def byt_system(self, namnet: str) -> None:
        (self.natet.falska / "system").write_text(f"{namnet}\n", encoding="utf-8")

    def lagg_uv_i_path(self) -> None:
        self._lanka("uv", self.rot / "program")

    def lagg_uv_i_hemmet(self) -> None:
        self._lanka("uv", self.hem / ".local/bin")

    def uv_gar_inte_att_hamta(self) -> None:
        (self.rot / "program/uv").unlink()
        (self.natet.falska / "uv.sh").unlink()

    def paketen_gar_inte_att_hamta(self) -> None:
        (self.natet.falska / "utan_paket").touch()

    def kor_som_fil(self) -> subprocess.CompletedProcess[str]:
        assert SKRIPTET.is_file(), f"{SKRIPTET} saknas"
        return self._kor(["sh", str(SKRIPTET)])

    def kor_genom_standard_in(self, skriptet: Path = SKRIPTET) -> subprocess.CompletedProcess[str]:
        """Som raden i README, där curl skickar skriptet till sh."""
        assert skriptet.is_file(), f"{skriptet} saknas"
        return self._kor(["sh", "-c", 'cat "$0" | sh', str(skriptet)])

    def installera(self) -> None:
        svar = self.kor_som_fil()
        assert svar.returncode == 0, svar.stdout + svar.stderr

    def dubbelklicka(self, *argument: str) -> subprocess.CompletedProcess[str]:
        """Kör ikonen som Finder gör. Loggen från uv gäller sedan bara den starten."""
        (self.rot / "logg").unlink(missing_ok=True)
        return self._kor([str(self.ikonen), *argument])

    def starten(self) -> list[str]:
        """Argumenten till `uv run`, eller inga när programmet inte har startats."""
        argument = uvs_argument(self.rot)
        return argument[argument.index("run") :] if "run" in argument else []

    def installerat(self) -> dict[str, str]:
        """Verktygets filer som de ligger i hemkatalogen."""
        filerna = (self.verktyget / namn for namn in verktygets_filer())
        return {fil.name: fil.read_text(encoding="utf-8") for fil in filerna if fil.is_file()}

    def allt_i_hemmet(self) -> dict[str, bytes | None]:
        """Varje fil i hemkatalogen med sitt innehåll, och varje mapp med None."""
        return {
            str(vag.relative_to(self.hem)): vag.read_bytes() if vag.is_file() else None
            for vag in self.hem.rglob("*")
        }

    def _lanka(self, programmet: str, katalogen: Path) -> None:
        katalogen.mkdir(parents=True, exist_ok=True)
        (katalogen / programmet).symlink_to(self.programmen / programmet)

    def _kor(self, kommandot: list[str]) -> subprocess.CompletedProcess[str]:
        return kor(kommandot, self.hem, self.miljon, GRANSEN)
