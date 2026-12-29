# German glossary

Terms every `de.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- Address the user with **du**: “Klicke, um die Siedlung zu bearbeiten”, “Möchtest du … wirklich …?”.
- Buttons and menu items take the infinitive: “Karte speichern”, “Alle entfernen”.
- Tooltips are a short imperative or a noun phrase; “Bitte” only where English insists on “please”.
- Quotes are „…“. Keys are named as on German keyboards: Strg, Umschalt, Alt, Entf, Eingabe.
- Brand and product names stay: Azgaar, Armoria, Dropbox, Discord.
- The product names are translated: “Fantasy-Kartengenerator”, in full “Azgaars Fantasy-Kartengenerator”; the assistant is “Azgaar-Assistent”.

## Map

| English                      | German                          | Note                                     |
| ---------------------------- | ------------------------------- | ---------------------------------------- |
| map                          | Karte                           |                                          |
| burg                         | Siedlung                        | never „Burg“: in German it is a castle   |
| capital                      | Hauptstadt                      |                                          |
| port                         | Hafen                           |                                          |
| state                        | Staat                           |                                          |
| province                     | Provinz                         |                                          |
| culture                      | Kultur                          |                                          |
| development / era            | Entwicklung / Epoche            | a people's technology level, 0–100       |
| religion                     | Religion                        |                                          |
| namesbase                    | Namensbasis (pl. Namensbasen)   |                                          |
| heightmap                    | Höhenkarte                      |                                          |
| template (heightmap)         | Vorlage                         |                                          |
| cell                         | Zelle                           |                                          |
| grid                         | Raster                          |                                          |
| seed                         | Seed                            |                                          |
| biome                        | Biom                            |                                          |
| feature (island, lake…)      | Geoobjekt                       | „Objekt“ where the context is clear      |
| continent / island / isle    | Kontinent / Insel / Eiland      |                                          |
| lake / sea / ocean / gulf    | See / Meer / Ozean / Golf       |                                          |
| coastline / coast / shore    | Küstenlinie / Küste / Ufer      |                                          |
| river / source / mouth       | Fluss / Quelle / Mündung        |                                          |
| route / road / trail / sea lane | Route / Straße / Pfad / Seeweg |                                         |
| elevation, height / depth    | Höhe / Tiefe                    |                                          |
| precipitation                | Niederschlag                    |                                          |
| temperature                  | Temperatur                      |                                          |
| population / rural / urban   | Bevölkerung / ländlich / städtisch |                                       |
| relief                       | Relief                          |                                          |
| relief pool / relief rule    | Relief-Pool / Reliefregel       |                                          |
| marker                       | Marker                          |                                          |
| label / added label          | Beschriftung / eigene Beschriftung |                                       |
| label group                  | Beschriftungsgruppe             |                                          |
| zone                         | Zone                            |                                          |
| emblem / coat of arms        | Wappen                          |                                          |
| heraldic / picture emblem    | heraldisches Wappen / Bildwappen |                                         |
| charge / tincture / field    | Wappenfigur / Tinktur / Feld    |                                          |
| division / ordinary          | Teilung / Heroldsbild           |                                          |
| note / legend                | Notiz / Legende                 |                                          |
| submap                       | Teilkarte                       |                                          |
| neutrals / wildlands         | not translated                  | map content                              |
| frame / band / trim (map border) | Rahmen / Band / Zierleiste | |
| points / rhumb lines / fleur-de-lis (compass rose) | Zacken / Rumbenlinien / Lilie | |

## Politics, military, economy

| English                      | German                          |
| ---------------------------- | ------------------------------- |
| diplomacy                    | Diplomatie                      |
| ally / enemy / vassal / suzerain | Verbündeter / Feind / Vasall / Lehnsherr |
| state form                   | Staatsform                      |
| military / regiment          | Militär / Regiment              |
| army / fleet / navy          | Armee / Flotte / Marine         |
| unit (military)              | Einheit                         |
| battle / attacker / defender | Schlacht / Angreifer / Verteidiger |
| journey / segment / stay     | Reise / Abschnitt / Aufenthalt  |
| transport type               | Transportart                    |
| market                       | Markt                           |
| good / goods                 | Ware / Waren                    |
| raw / manufactured good      | Rohstoff / Fertigware           |
| recipe                       | Rezept                          |
| production                   | Produktion                      |
| stock                        | Bestand                         |
| demand / supply              | Nachfrage / Angebot             |
| deal / trade                 | Geschäft / Handel               |
| treasury                     | Staatskasse                     |
| sales tax / poll tax         | Umsatzsteuer / Kopfsteuer       |
| prosperity / living standards | Wohlergehen / Lebensstandard    |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | verelendet / mittellos / arm / bescheiden / auskömmlich / blühend / wohlhabend / prachtvoll / glanzvoll / unvergleichlich |
| consumption / need / want    | Verbrauch / Bedürfnis (nie „Bedarf“) / Wunsch |
| product (economy) / townspeople / rural people | Produkt / Städter / Landvolk    |
| exports / imports / trade balance | Ausfuhr / Einfuhr / Handelsbilanz |
| inequality / tax burden      | Ungleichheit / Steuerlast       |
| sector: rural / manufacturing / trade | Land / Handwerk / Handel        |
| economy type: agrarian / artisan / mercantile | agrarisch / handwerklich / merkantil |
| tariff / embargo             | Zoll / Embargo                  |
| carriage (freight) / decima  | Fracht / Dezima                 |
| market license / margin      | Marktlizenz / Marktspanne       |
| upkeep / corruption          | Unterhalt / Korruption          |

## Interface

| English                      | German                          |
| ---------------------------- | ------------------------------- |
| layer                        | Ebene                           |
| style / style element        | Stil / Stilelement              |
| preset                       | Vorlage                         |
| options / settings           | Optionen / Einstellungen        |
| tools / editor / overview    | Werkzeuge / Editor / Übersicht  |
| generate / regenerate        | generieren / neu generieren     |
| lock / unlock                | sperren / entsperren            |
| undo / redo                  | Rückgängig / Wiederholen        |
| toggle (a layer)             | ein-/ausblenden                 |
| save / load                  | speichern / laden               |
| download / upload            | herunterladen / hochladen       |
| export / import              | exportieren / importieren       |
| icon / icon set              | Symbol / Symbolsatz             |
| custom icon / icon library   | eigenes Symbol / Symbolbibliothek |
| glyph                        | Glyphe                          |
| brush                        | Pinsel                          |
| opacity / stroke / fill      | Deckkraft / Kontur / Füllung    |
| scale bar / compass rose     | Maßstabsleiste / Windrose       |
| Azgaar Assistant             | Azgaar-Assistent                |
| chat / proposal / tier       | Chat / Vorschlag / Stufe        |
| guest / member / key         | Gast / Mitglied / Schlüssel     |
| provider                     | Anbieter                        |
| view-only                    | nur zur Ansicht                 |

## Climate

| English          | Translation          |
| ---------------- | -------------------- |
| Climate Editor   | Klima-Editor         |
| World Editor     | Welt-Editor          |
| prevailing winds | Vorherrschende Winde |
| monsoon          | Monsun               |
| gyre             | Meereswirbel         |
| anomaly          | Anomalie             |
| wind force       | Windstärke           |
