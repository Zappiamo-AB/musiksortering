#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Installerar Genreredigeraren på en Mac, med en ikon på skrivbordet.
# Kör skriptet igen för att reparera installationen.
set -eu

installera() {
    [ "$(uname)" = Darwin ] || { echo "Genreredigeraren finns bara för Mac." >&2; exit 1; }
    # Körs när set -e stoppar skriptet. Tas bort när installationen har lyckats.
    trap 'echo "Installationen misslyckades. Kontrollera nätet och försök igen." >&2' EXIT
    katalogen="$HOME/.local/share/genreredigerare"
    ikonen="$HOME/Desktop/Genreredigeraren.command"
    PATH="$PATH:$HOME/.local/bin"
    mkdir -p "$katalogen" "$HOME/Desktop"

    if ! command -v uv >/dev/null 2>&1; then
        echo "Hämtar uv, som kör programmet …"
        tillfallig=$(mktemp -d)
        # Samma version som i .github/workflows/ci.yml.
        curl -fLsS https://astral.sh/uv/0.14.0/install.sh -o "$tillfallig/uv.sh"
        UV_NO_MODIFY_PATH=1 UV_INSTALL_DIR="$HOME/.local/bin" sh "$tillfallig/uv.sh"
        rm -rf "$tillfallig"
    fi

    cat > "$katalogen/uppdatera.sh" <<'SLUT'
#!/bin/sh
# Hämtar den senaste versionen. Den gamla ligger kvar orörd om hämtningen misslyckas.
set -eu
katalogen="$HOME/.local/share/genreredigerare"
tillfallig=$(mktemp -d)
trap 'rm -rf "$tillfallig"' EXIT
curl -fLsS --connect-timeout 5 --max-time 30 -o "$tillfallig/repo.tar.gz" \
    https://codeload.github.com/Zappiamo-AB/musiksortering/tar.gz/refs/heads/main
tar -xzf "$tillfallig/repo.tar.gz" -C "$tillfallig"
ny="$tillfallig/musiksortering-main/verktyg/genreredigerare"
[ -f "$ny/genreredigerare.py" ]
[ -f "$ny/uv.lock" ]
cp "$ny"/*.py "$ny/pyproject.toml" "$ny/uv.lock" "$ny/COPYING" "$katalogen/"
SLUT

    echo "Hämtar Genreredigeraren …"
    sh "$katalogen/uppdatera.sh"
    uv sync --frozen --quiet --project "$katalogen"

    # Efter hämtningen, så att en misslyckad första installation inte lämnar en ikon.
    cat > "$ikonen" <<'SLUT'
#!/bin/sh
# Startar Genreredigeraren i Manuell hantering i Google Drive för datorn.
katalogen="$HOME/.local/share/genreredigerare"
PATH="$PATH:$HOME/.local/bin"
echo "Letar efter en ny version …"
sh "$katalogen/uppdatera.sh" 2>/dev/null || echo "Ingen ny version kunde hämtas. Den installerade startas."
mappen=${1:-}
if [ -z "$mappen" ]; then
    for en in "$HOME"/Library/CloudStorage/GoogleDrive-*/*/Musiksortering/"Manuell hantering"; do
        if [ -d "$en" ]; then mappen=$en; break; fi
    done
fi
if [ -z "$mappen" ]; then
    echo "Hittar inte Musiksortering. Starta Google Drive för datorn, logga in och försök igen."
    exit 1
fi
exec uv run --frozen --project "$katalogen" python "$katalogen/genreredigerare.py" "$mappen"
SLUT
    chmod +x "$ikonen"
    trap - EXIT
    echo "Klart. Dubbelklicka på Genreredigeraren på skrivbordet."
}

# Sist, så att en avbruten hämtning aldrig kör ett halvt skript.
installera
