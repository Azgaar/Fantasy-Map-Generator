# Czech glossary

Terms every `cs.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- Address the user with **ty** only where unavoidable; prefer impersonal wording: “Opravdu smazat sídlo?”, “Kliknutím upravíte sídlo”.
- Buttons and menu items take the infinitive or a noun: “Uložit mapu”, “Smazat vše”, “Načtení”.
- Tooltips use “Kliknutím …” or the infinitive: “Kliknutím seřadíte podle …”, “Kliknutím změníte značku”.
- Dialog titles and editor names are noun phrases: “Editor kultur”, “Přehled řek”.
- Quotes are „…“. Capitalize only the first word of a label: “Editor kultur”, not “Editor Kultur”.
- Keys keep their keyboard names: Ctrl, Shift, Alt, Delete, Enter, Esc; Space is “Mezerník”.
  Key hints use a dash: “Esc — zrušit”, “Shift + klik — …”.
- Shorten only where the label must fit: “Prům. cena”, “Vel. tipů”.
- Link text inserted into a sentence takes the case the sentence needs; prefer wording that keeps a brand link in the nominative.
- Azgaar is declined: “Azgaarův asistent”, “Napište Azgaarovi”.
- Brand and product names stay: FMG, Armoria, Dropbox, Discord, Google.
- The product names are translated: “Generátor fantasy map”, in full “Azgaarův generátor fantasy map”; the assistant is “Azgaarův asistent”.

## Map

| English                         | Czech                                   | Note                                              |
| ------------------------------- | --------------------------------------- | ------------------------------------------------- |
| map                             | mapa                                    |                                                   |
| burg                            | sídlo (n.)                              | any settlement; “město” only in flavour text      |
| capital                         | hlavní město                            |                                                   |
| port                            | přístav                                 |                                                   |
| state                           | stát                                    |                                                   |
| province                        | provincie                               |                                                   |
| culture                         | kultura                                 |                                                   |
| development / era               | vyspělost / epocha                      | a people's technology level, 0–100                |
| religion                        | náboženství                             |                                                   |
| namesbase                       | databáze jmen                           |                                                   |
| heightmap                       | výšková mapa                            | the layer is “Výška”                              |
| template (heightmap)            | šablona                                 |                                                   |
| cell                            | buňka                                   |                                                   |
| grid                            | mřížka                                  |                                                   |
| seed                            | seed                                    |                                                   |
| biome                           | biom                                    |                                                   |
| feature (island, lake…)         | útvar                                   |                                                   |
| continent / island / isle       | kontinent / ostrov / ostrůvek           |                                                   |
| lake / sea / ocean / gulf       | jezero / moře / oceán / záliv           |                                                   |
| freshwater / salt lake          | sladkovodní / slané jezero              |                                                   |
| coastline / coast, shore        | pobřežní čára / pobřeží, břeh           |                                                   |
| river / source / mouth          | řeka / pramen / ústí                    |                                                   |
| route / road / trail / sea lane | trasa / silnice / stezka / námořní cesta | “trasa” also for a pathfinder result              |
| elevation, height / depth       | výška / hloubka                         |                                                   |
| sea level                       | hladina moře                            |                                                   |
| precipitation                   | srážky                                  |                                                   |
| temperature                     | teplota                                 |                                                   |
| population / rural / urban      | populace / venkovská / městská          |                                                   |
| area                            | rozloha                                 |                                                   |
| relief, relief icon             | ikony reliéfu, ikona reliéfu            |                                                   |
| contours / hachures             | vrstevnice / šrafy                      |                                                   |
| marker / marker type            | značka / typ značky                     |                                                   |
| label / label group             | popisek / skupina popisků               |                                                   |
| zone                            | zóna                                    |                                                   |
| emblem, COA                     | znak                                    |                                                   |
| charge / tincture / field       | figura / barva / pole                   | heraldic terms                                    |
| shield                          | štít                                    |                                                   |
| note / legend                   | poznámka / legenda                      |                                                   |
| submap                          | podmapa                                 |                                                   |
| neutral lands                   | neutrální území                         |                                                   |
| expansionism                    | expanzionismus                          |                                                   |
| deity / believers               | božstvo / vyznavači                     |                                                   |
| frame / band / trim (map border) | Rám / Pás / Lem | |
| points / rhumb lines / fleur-de-lis (compass rose) | Cípy / Loxodromy / Lilie | |

## Politics, military, economy

| English                          | Czech                                    |
| -------------------------------- | ---------------------------------------- |
| diplomacy / relations            | diplomacie / vztahy                      |
| ally / friendly / neutral        | spojenec / přátelský / neutrální         |
| rival / enemy                    | rival / nepřítel                         |
| vassal / suzerain                | vazal / suzerén                          |
| regiment                         | pluk                                     |
| army / fleet / navy              | armáda / flotila / námořnictvo           |
| battle / attacker / defender     | bitva / útočník / obránce                |
| journey / segment / stay         | cesta / úsek / pobyt                     |
| market                           | trh                                      |
| good / goods                     | zboží                                    |
| recipe / ingredient              | receptura / surovina                     |
| production                       | výroba                                   |
| stock                            | zásoby                                   |
| demand / supply                  | poptávka / nabídka                       |
| deal / trade                     | obchod / obchodování                     |
| price / base price               | cena / základní cena                     |
| wealth / treasury                | bohatství / pokladna                     |
| prosperity / living standards    | blahobyt / životní úroveň                |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | zbídačení / bída / chudoba / skromný dostatek / dostatek / rozkvět / zámožnost / přepych / nádhera / nevídané bohatství |
| consumption / need / want        | spotřeba / potřeba / choutka             |
| product (economy) / townspeople / rural people | produkt / měšťané / venkované            |
| exports / imports / trade balance | vývoz / dovoz / obchodní bilance         |
| inequality / tax burden          | nerovnost / daňové břemeno               |
| sector: rural / manufacturing / trade | venkov / řemesla / obchod                |
| economy type: agrarian / artisan / mercantile | zemědělská / řemeslná / kupecká          |

## Interface

| English                          | Czech                                    |
| -------------------------------- | ---------------------------------------- |
| layer                            | vrstva                                   |
| style / preset                   | styl / předvolba                         |
| options / settings               | možnosti / nastavení                     |
| tools / editor / overview        | nástroje / editor / přehled              |
| generate / regenerate            | generovat / vygenerovat znovu            |
| lock / unlock                    | zamknout / odemknout                     |
| undo / redo                      | zpět / znovu                             |
| save / load                      | uložit / načíst                          |
| export / import                  | exportovat / importovat                  |
| download / upload                | stáhnout / nahrát                        |
| icon / icon set                  | ikona / sada ikon                        |
| opacity / stroke / fill          | průhlednost / obrys / výplň              |
| scale bar / compass rose         | měřítko / větrná růžice                  |
| ruler                            | pravítko                                 |
| preview                          | náhled                                   |
| Azgaar Assistant                 | Azgaarův asistent                        |
| provider / API key               | poskytovatel / klíč API                  |
| view-only                        | jen k prohlížení                         |

## Climate

| English          | Translation        |
| ---------------- | ------------------ |
| Climate Editor   | Editor klimatu     |
| World Editor     | Editor světa       |
| prevailing winds | Převládající větry |
| monsoon          | Monzun             |
| gyre             | Oceánský vír       |
| anomaly          | Anomálie           |
| wind force       | Síla větru         |
