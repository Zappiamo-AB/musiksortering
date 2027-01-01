import asyncio, subprocess, sys, tempfile, threading
from pathlib import Path
from unittest import mock
sys.path.insert(0, str(Path(__file__).parent))
import genreredigerare as g
from mutagen.id3 import ID3, GEOB, TPE1, TIT2, TCON, TDRC, TXXX, APIC
from mutagen.mp4 import MP4, MP4FreeForm
from mutagen.flac import FLAC, Picture

d = Path(tempfile.mkdtemp()); g.LOGGEN = d / "logg" / "l.jsonl"
m = d / "musik"; (m / "under").mkdir(parents=True)
def ff(namn, *a):
    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=duration=2",*a,str(m/namn)],check=True)
def ljudet(f):
    return subprocess.run(["ffmpeg","-v","error","-i",str(f),"-map","0:a","-f","md5","-"],capture_output=True,text=True,check=True).stdout
cue = GEOB(encoding=0,mime="application/octet-stream",filename="",desc="Serato Markers2",data=bytes(range(256))*20)
def id3(f, ver):
    a = g.MED_ID3[f.suffix](f)
    if a.tags is None: a.add_tags()
    t=a.tags; t.clear()
    for r in (cue,TPE1(encoding=1,text=["Ture Turbot","Stig Spigg"]),TIT2(encoding=1,text=["Åska"]),TCON(encoding=1,text=["[House]"]),TDRC(encoding=0,text=["2014-05-06"]),APIC(encoding=0,mime="image/png",type=3,desc="",data=b"x"*500)): t.add(r)
    if ver==3: t.update_to_v23()
    a.save(v2_version=ver, v23_sep=None)
ff("v23.mp3"); id3(m/"v23.mp3",3)
ff("under/v24.mp3"); id3(m/"under/v24.mp3",4)
ff("a.aiff"); id3(m/"a.aiff",3)
ff("w.wav"); id3(m/"w.wav",3)
ff("tom.mp3","-map_metadata","-1","-id3v2_version","0","-write_xing","0")
ff("tom.wav","-fflags","+bitexact")
ff("f.flac"); f=FLAC(m/"f.flac"); f["genre"]=["Pop","Disco"]; f["title"]="Natt"; f["serato_markers_v2"]="abc"
p=Picture(); p.data=b"y"*99; f.add_picture(p); f.save()
ff("o.ogg","-ac","2","-c:a","vorbis","-strict","-2"); f=g.mutagen.File(m/"o.ogg"); f["genre"]=["Rock"]; f["title"]="Dag"; f.save()
ff("m.m4a"); f=MP4(m/"m.m4a"); f["\xa9gen"]=["Pop"]; f["----:com.serato.dj:markersv2"]=[MP4FreeForm(b"cue\x00")]; f.save()
(m/"trasig.mp3").write_bytes(b"inte ljud"*50); (m/"._v23.mp3").write_bytes(b"x")

filer=[f for f in g.hitta(m) if f.name!="trasig.mp3"]
for f in filer:
    a0,b0,ino=ljudet(f),f.read_bytes(),f.stat().st_ino
    o0=g.ovriga_taggar(g.oppna(f),g.GENRE); v0=getattr(g.oppna(f).tags,"version",None)
    fore=g.andra(f,g.GENRE,["2 RADIO 80s & Åäö"])
    ny=g.oppna(f)
    assert g.las_falt(ny,g.GENRE)==["2 RADIO 80s & Åäö"],f
    assert ljudet(f)==a0,f; assert f.stat().st_ino==ino
    assert o0==g.ovriga_taggar(ny,g.GENRE),f
    if v0: assert ny.tags.version==v0,(f,v0,ny.tags.version)
    if f.name=="v23.mp3": assert ny.tags["GEOB:Serato Markers2"].data==cue.data and "TYER" in ny.tags and ny.tags["TPE1"].text==["Ture Turbot","Stig Spigg"], dict(ny.tags).keys()
    g.andra(f,g.GENRE,fore); assert g.las_falt(g.oppna(f),g.GENRE)==fore
    print("ok",f.name,fore,v0,"identisk efter ångra" if f.read_bytes()==b0 else "")
# titel och artist i varje format: bara det fältet ändras, och ångra ger tillbaka värdena
for f in filer:
    for falt in (g.TITEL,g.ARTIST):
        a0,ovr=ljudet(f),g.ovriga_taggar(g.oppna(f),falt); fore=g.andra(f,falt,["Åäö (Remix); & 'x'"])
        assert g.las_falt(g.oppna(f),falt)==["Åäö (Remix); & 'x'"] and g.ovriga_taggar(g.oppna(f),falt)==ovr and ljudet(f)==a0,(f,falt)
        g.andra(f,falt,fore); assert g.las_falt(g.oppna(f),falt)==fore,(f,falt,fore)
print("ok titel och artist i",len(filer),"filer")
L=lambda namn,falt,*v: g.Lat(Path(namn),{falt:list(v)})
assert g.forslag(L("01 Natt (Remix).wav",g.TITEL),g.TITEL)=="Natt (Remix)" and g.forslag(L("1-01 Natt.mp3",g.TITEL,""),g.TITEL)=="Natt"
assert g.forslag(L("Natt.wav",g.TITEL),g.TITEL)=="Natt" and g.forslag(L("01 Natt.wav",g.TITEL,"99 X"),g.TITEL)=="99 X" and g.forslag(L("01 N.mp3",g.ARTIST),g.ARTIST)==""
assert g.tolka(L("a",g.ARTIST,"A"),g.ARTIST," B; C ")==["B; C"] and g.tolka(L("a",g.ARTIST,"A","B"),g.ARTIST,"A; C;")==["A","C"]
# en kontroll som fallerar lämnar filen orörd
f=m/"v23.mp3"; b=f.read_bytes(); riktig=g.satt_falt
def elak(fil,falt,v):
    riktig(fil,falt,v); t=ID3(fil); t.delall("GEOB"); t.save(v2_version=3)
g.satt_falt=elak
try: g.andra(f,g.GENRE,["X"]); raise SystemExit("FEL: släpptes igenom")
except g.Taggfel as e: print("ok nekad:",e)
assert f.read_bytes()==b; g.satt_falt=riktig

# ID3v2.3 med UTF-8 (otillåtet men vanligt) får ändras, och ett okänt fält i ID3v2.2 får inte tappas
def ramen(namn,text,v):
    b=text; return namn.encode()+(len(b).to_bytes(3,"big") if v==2 else len(b).to_bytes(4,"big")+b"\0\0")+b
def raa(v,*ramar):
    b=b"".join(ramar)+b"\0"*100
    return b"ID3"+bytes([v,0,0,0,0,len(b)>>7,len(b)&127])+b
rent=(m/"tom.mp3").read_bytes(); u=d/"utf8.mp3"; u.write_bytes(raa(3,ramen("TIT2","\x03Är".encode(),3))+rent)
g.andra(u,g.GENRE,["X"]); assert str(g.oppna(u).tags["TIT2"])=="Är"; print("ok utf8 i v2.3")
e=d/"tom_kompositor.mp3"; e.write_bytes(raa(3,ramen("TIT2",b"\0Slut",3),ramen("TCOM",b"\1\xff\xfe",3))+rent); a0=ljudet(e)
g.andra(e,g.GENRE,["9 SET AVSLUT"]); assert g.las_falt(g.oppna(e),g.GENRE)==["9 SET AVSLUT"] and str(g.oppna(e).tags["TIT2"])=="Slut" and ljudet(e)==a0; print("ok tomt fält")
o=d/"okand.mp3"; o.write_bytes(raa(2,ramen("TT2",b"\0Slut",2),ramen("XYZ",b"\0hej",2))+rent); b=o.read_bytes()
try: g.andra(o,g.GENRE,["X"]); raise SystemExit("FEL: tappade fältet")
except g.Taggfel as e: assert "(XYZ)" in str(e),e; print("ok nekad:",e)
assert o.read_bytes()==b

async def vanta_tills(p,klart):
    for _ in range(200):
        await p.pause(0.05)
        if klart(): return
    raise SystemExit("hängde sig")

async def appen():
    app=g.Genreredigerare(m)
    async def vanta(p): await vanta_tills(p,lambda: not app.upptagen)
    async with app.run_test(size=(150,40)) as p:
        await vanta(p); print("genrer",app.genreval, "filer",len(app.latar))
        assert "[House]" in app.genreval
        # sök, markera alla, ny genre
        await p.press("slash",*"ture"); await p.press("enter"); await p.pause()
        assert app.query_one(g.DataTable).row_count==4
        await p.press("a","g"); await p.pause(); await p.press(*"nytt"); await p.pause()
        app.save_screenshot(str(Path(__file__).parent/"val.svg"))
        await p.press("enter"); await vanta(p)
        assert app.antal()["nytt"]==4,app.antal()
        # ångra
        await p.press("u"); await vanta(p); assert app.antal()["[House]"]==4,app.antal()
        # en låt, befintlig genre med piltangent
        await p.press("g"); await p.pause(); await p.press(*"pop"); await p.pause(); await p.press("enter"); await vanta(p)
        assert app.antal()["Pop"]==2,app.antal()
        # titel och artist på låten under markören, och ångra
        nyckel=app.under_markoren(); lat=app.latar[nyckel]; fil=Path(nyckel); titeln,artisten=lat.varden[g.TITEL],lat.varden[g.ARTIST]
        await p.press("t"); await p.pause(); app.screen.query_one("#text").value="Ny titel"; await p.pause()
        app.save_screenshot(str(Path(__file__).parent/"text.svg")); await p.press("enter"); await vanta(p)
        assert g.las_falt(g.oppna(fil),g.TITEL)==["Ny titel"] and app.latar[nyckel].text(g.TITEL)=="Ny titel"
        await p.press("u"); await vanta(p); assert g.las_falt(g.oppna(fil),g.TITEL)==titeln
        await p.press("r"); await p.pause(); app.screen.query_one("#text").value="   "; await p.press("enter"); await p.pause(); assert g.las_falt(g.oppna(fil),g.ARTIST)==artisten
        await p.press("r"); await p.pause(); app.screen.query_one("#text").value="Stig Spigg; Ture Turbot"; await p.press("enter"); await vanta(p)
        assert g.las_falt(g.oppna(fil),g.ARTIST)==(["Stig Spigg","Ture Turbot"] if len(artisten)>1 else ["Stig Spigg; Ture Turbot"])
        await p.press("u"); await vanta(p); assert g.las_falt(g.oppna(fil),g.ARTIST)==artisten
        await p.press("a","t"); await p.pause(); assert len(app.screen_stack)==1; await p.press("a"); print("ok titel och artist i appen")
        # esc avbryter
        await p.press("g"); await p.pause(); await p.press("escape"); await p.pause(); assert len(app.screen_stack)==1
        # sidolistan
        await p.press("slash"); app.query_one("#sok").value=""; await p.pause()
        app.query_one("#genrer").focus(); app.query_one("#genrer").highlighted=app.genreval.index("[House]"); await p.press("enter"); await p.pause()
        assert app.query_one(g.DataTable).row_count==3
        await p.press("space"); assert len(app.markerade)==1
        app.save_screenshot(str(Path(__file__).parent/"app.svg"))
        await p.press("q")
async def flyttarna(bara_manuell):
    enhet=Path(tempfile.mkdtemp())
    for n in ("Osorterat","Sorterat/Dance","Manuell hantering/under","Dubbletter"): (enhet/n).mkdir(parents=True)
    M,O=enhet/"Manuell hantering",enhet/"Osorterat"; kalla=(m/"v23.mp3").read_bytes()
    for n in ("a.mp3","under/b.mp3","krock.mp3"): (M/n).write_bytes(kalla)
    (O/"krock.mp3").write_bytes(b"annan"); (enhet/"Sorterat/Dance/s.mp3").write_bytes(kalla)
    (M/"tom.mp3").write_bytes((m/"tom.mp3").read_bytes()); ino=(M/"a.mp3").stat().st_ino
    app=g.Genreredigerare((M if bara_manuell else enhet).resolve())
    async def vanta(p): await vanta_tills(p,lambda: not app.upptagen)
    async with app.run_test(size=(150,40)) as p:
        await vanta(p); n0=len(app.latar)
        await p.press("a","o"); await vanta(p)
        assert (O/"a.mp3").read_bytes()==kalla and (O/"a.mp3").stat().st_ino==ino and (O/"b.mp3").exists() and not (M/"a.mp3").exists()
        assert (O/"krock.mp3").read_bytes()==b"annan" and (M/"krock.mp3").exists() and (M/"tom.mp3").exists() and (enhet/"Sorterat/Dance/s.mp3").exists()
        assert len(app.latar)==(n0-2 if bara_manuell else n0) and len(app.flyttade)==2
        await p.press("u"); await vanta(p); assert (M/"a.mp3").exists() and (M/"under/b.mp3").exists() and not (O/"a.mp3").exists() and len(app.latar)==n0
        # sorterad av tjänsten innan ångra: ett fel och inget annat
        await p.press("a","o"); await vanta(p); (O/"a.mp3").rename(enhet/"Sorterat/Dance/a.mp3"); await p.press("u"); await vanta(p)
        assert not (M/"a.mp3").exists() and (M/"under/b.mp3").exists() and (enhet/"Sorterat/Dance/a.mp3").exists()
    print("ok flytt till Osorterat", "från Manuell hantering" if bara_manuell else "från hela enheten")
def enhet_med_sorterat():
    enhet=Path(tempfile.mkdtemp()).resolve()
    for n in ("Osorterat","Sorterat/Dance","Manuell hantering/under"): (enhet/n).mkdir(parents=True)
    for plats,genre in (("Sorterat/Dance/a","2 DANCE"),("Sorterat/b","2 DANCE"),("Sorterat/c","2 RADIO 80s"),("Manuell hantering/under/d","Fel tagg")):
        fil=enhet/f"{plats}.mp3"; fil.write_bytes((m/"v23.mp3").read_bytes()); g.andra(fil,g.GENRE,[genre])
    (enhet/"Sorterat/trasig.mp3").write_bytes(b"inte ljud"*50)
    return enhet
def sorterat_hittas():
    enhet=enhet_med_sorterat()
    for start in (".","Manuell hantering","Manuell hantering/under","Sorterat","Sorterat/Dance","Osorterat"):
        assert g.hitta_sorterat(enhet/start)==enhet/"Sorterat",start
    with mock.patch.object(g.Path,"home",lambda: enhet):
        assert g.hitta_sorterat(m) is None
        drive=enhet/"Library/CloudStorage/GoogleDrive-x/Delade enheter/Musiksortering/Sorterat"; drive.mkdir(parents=True)
        assert g.hitta_sorterat(m)==drive
    print("ok Sorterat hittas")
async def genrerna_i_sorterat():
    """Rutan öppnas innan Sorterat är läst, och fylls på när det är klart."""
    enhet=enhet_med_sorterat(); M,S=enhet/"Manuell hantering",enhet/"Sorterat"; slapp=threading.Event(); riktig=g.hitta
    def trog(mappen):
        if mappen==S: slapp.wait(10)
        return riktig(mappen)
    app=g.Genreredigerare(M,S)
    with mock.patch.object(g,"hitta",trog):
        async with app.run_test(size=(150,40)) as p:
            await vanta_tills(p,lambda: not app.upptagen); await p.press("g"); await p.pause(); ruta=app.screen
            assert ruta.val==["Fel tagg"] and "Läser" in ruta.gissare.kallan,ruta.val
            slapp.set(); await vanta_tills(p,lambda: app.sorterade_genrer); await p.pause()
            assert ruta.val==["2 DANCE","2 RADIO 80s","Fel tagg"],ruta.val
            assert ruta.raden("2 DANCE").plain=="★ 2 DANCE  (förslag, 2)" and "finns inte i Sorterat" in ruta.raden("Fel tagg").plain
            assert app.gissare.kallan=="Genrer från 4 låtar i Sorterat, 1 gick inte att läsa",app.gissare.kallan
            sidan=app.screen_stack[0].query_one("#genrer"); rader=[str(o.prompt) for o in sidan.options]
            assert rader==["Alla  (1)","Fel tagg  (1)","Fler genrer i Sorterat (g byter)","2 DANCE  (2)","2 RADIO 80s  (1)"],rader
            assert [o.disabled for o in sidan.options]==[False,False,True,True,True] and sidan.options[1].prompt.style=="yellow"
            await p.press(*"80s"); await p.press("enter"); await vanta_tills(p,lambda: not app.upptagen)
    assert g.las_falt(g.oppna(M/"under/d.mp3"),g.GENRE)==["2 RADIO 80s"]
    print("ok genrerna i hela Sorterat")
def gissningen():
    def lat(namn,genre,artist,titel="Natt",langd=200,**k): return g.Lat(Path(namn),{g.GENRE:[genre] if genre else [],g.TITEL:[titel],g.ARTIST:[artist]},langd=langd,**k)
    facit=[lat(f"h{i}","1 HOUSE ELECTRO","Ture Turbot",langd=400,bpm="128") for i in range(4)]+[lat(f"r{i}","2 RADIO ROCK","Stig Spigg",bpm="90",ar="1985") for i in range(4)]
    gissare=g.Gissare(facit,{})
    assert gissare.forslag([lat("x","Electronica","Ture Turbot, Ny Artist",langd=390)])[0]=="1 HOUSE ELECTRO"
    assert gissare.forslag([lat("x","Dance","Okänd","Dag (Stig Spigg Remix)")])[0]=="2 RADIO ROCK"
    assert gissare.forslag([lat("x","2 RADIO ROCK","Ture Turbot")])==[] and g.Gissare([],{}).forslag([lat("x","Dance","A")])==[]
    assert gissare.forslag([lat("x","","Stig Spigg")])[0]=="2 RADIO ROCK"
    # loggen: äldre rader utan fältnamn räknas, andra fält och trasiga rader gör det inte
    logg=d/"gissa.jsonl"; logg.write_text("\n".join(['{"fore":["Dance"],"efter":["2 RADIO ROCK"]}']*9+['{"falt":"titel","fore":["Dance"],"efter":["X"]}',"trasig","[]"]))
    byten=g.tidigare_byten(logg)
    assert byten=={"Dance":{"2 RADIO ROCK":9}},byten
    okand=lat("x","Dance","Okänd",langd=0); assert g.Gissare(facit+[lat("h9","1 HOUSE ELECTRO","B")],{}).forslag([okand])[0]=="1 HOUSE ELECTRO"
    assert g.Gissare(facit+[lat("h9","1 HOUSE ELECTRO","B")],byten).forslag([okand])[0]=="2 RADIO ROCK"
    print("ok gissningen")
gissningen(); sorterat_hittas(); asyncio.run(genrerna_i_sorterat())
asyncio.run(flyttarna(True)); asyncio.run(flyttarna(False))
asyncio.run(appen()); print("loggrader",len(g.LOGGEN.read_text().splitlines())); print("ALLT OK")
