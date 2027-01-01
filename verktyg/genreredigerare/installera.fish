#!/usr/bin/env fish
# SPDX-License-Identifier: GPL-2.0-or-later
# Installerar genreredigeraren i ~/.local/share/genreredigerare och kommandot `genre` i fish
# (R25 punkt 4). Kör skriptet igen för att uppdatera.
#
#     fish verktyg/genreredigerare/installera.fish
#
# Därefter: genre <mapp>
# Avinstallera: rm -r ~/.local/share/genreredigerare ~/.config/fish/functions/genre.fish

if not command -q uv
    echo "uv saknas. Installera det med: brew install uv" >&2
    exit 1
end

set -l har (path resolve (status dirname))
set -l till ~/.local/share/genreredigerare
set -l katalogen (string escape $till)

# Kommandot kör den låsta miljön, som uv skapar i katalogen första gången. `--project` byter inte
# mapp, så en relativ sökväg gäller från mappen som användaren står i.
mkdir -p $till
and cp $har/*.py $har/pyproject.toml $har/uv.lock $har/COPYING $till/
and alias --save genre "uv run --frozen --project $katalogen python $katalogen/genreredigerare.py" >/dev/null
or begin
    echo "Installationen misslyckades." >&2
    exit 1
end

# Den tidigare versionen låg i ~/bin.
rm -f ~/bin/genreredigerare.py ~/bin/genregissning.py

echo "Klart. Starta med: genre <mapp>"
