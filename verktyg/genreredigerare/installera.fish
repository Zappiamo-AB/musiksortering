#!/usr/bin/env fish
# Installerar genreredigeraren i ~/bin och kommandot `genre` i fish. Kör den igen för att uppdatera.
#
#     fish verktyg/genreredigerare/installera.fish
#
# Därefter: genre <mapp>
# Avinstallera: rm ~/bin/genreredigerare.py ~/bin/genregissning.py ~/.config/fish/functions/genre.fish

if not command -q uv
    echo "uv saknas. Installera det med: brew install uv" >&2
    exit 1
end

set -l har (path resolve (status dirname))
mkdir -p ~/bin
and cp $har/genreredigerare.py $har/genregissning.py ~/bin/
and alias --save genre 'uv run --script ~/bin/genreredigerare.py' >/dev/null
or begin
    echo "Installationen misslyckades." >&2
    exit 1
end

echo "Klart. Starta med: genre <mapp>"
