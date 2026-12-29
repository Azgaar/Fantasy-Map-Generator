# Italian glossary

Terms every `it.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- Address the user with **tu**: “Vuoi davvero eliminare il borgo?”, “Clicca per modificare”.
- Buttons and menu items take the infinitive: “Salva mappa”, “Rimuovi tutto”.
- Tooltips are a short imperative or a noun phrase: “Clicca per modificare il borgo”, “Trascina per spostare”.
- Keys are named as on Italian keyboards: Ctrl, Maiusc, Alt, Canc, Invio, Esc.
- Brand and product names stay: Azgaar, Armoria, Dropbox, Discord.
- The product names are translated: “Generatore di mappe fantasy”, in full “Generatore di mappe fantasy di Azgaar”; the assistant is “Assistente di Azgaar”.

## Map

| English                         | Italian                        | Note                                      |
| ------------------------------- | ------------------------------ | ----------------------------------------- |
| map                             | mappa                          |                                           |
| burg                            | borgo (pl. borghi)             | any settlement, from hamlet to capital    |
| capital                         | capitale                       |                                           |
| port                            | porto                          |                                           |
| state                           | stato                          | capitalized “Stato” for the polity        |
| province                        | provincia                      |                                           |
| culture                         | cultura                        |                                           |
| development / era               | sviluppo / epoca               | a people's technology level, 0–100        |
| religion                        | religione                      |                                           |
| namesbase                       | base di nomi (pl. basi di nomi) |                                          |
| heightmap                       | mappa delle altezze            | the layer is “Altezze”                    |
| template (heightmap)            | modello                        |                                           |
| cell                            | cella                          |                                           |
| grid                            | griglia                        |                                           |
| seed                            | seme                           |                                           |
| biome                           | bioma                          |                                           |
| feature (island, lake…)         | elemento geografico            | “elemento” where the context is clear     |
| continent / island / isle       | continente / isola / isolotto  |                                           |
| lake / sea / ocean / gulf       | lago / mare / oceano / golfo   |                                           |
| coastline / coast / shore       | linea costiera / costa / riva  |                                           |
| river / source / mouth          | fiume / sorgente / foce        |                                           |
| route / road / trail / sea lane | percorso / strada / sentiero / rotta marittima | “route” is the generic term |
| elevation, height / depth       | altitudine, altezza / profondità |                                         |
| precipitation                   | precipitazioni                 |                                           |
| temperature                     | temperatura                    |                                           |
| population / rural / urban      | popolazione / rurale / urbana  |                                           |
| relief                          | rilievo                        |                                           |
| relief pool / relief rule       | insieme di rilievi / regola di rilievo |                                   |
| marker                          | segnaposto                     |                                           |
| label / added label             | etichetta / etichetta aggiunta |                                           |
| label group                     | gruppo di etichette            |                                           |
| zone                            | zona                           |                                           |
| emblem / coat of arms           | stemma / emblema               | “stemma” for heraldry                     |
| charge / tincture / field       | figura araldica / smalto / campo | heraldic terms                          |
| division / ordinary             | partizione / pezza onorevole   | heraldic terms                            |
| note / legend                   | nota / legenda                 |                                           |
| submap                          | sottomappa                     |                                           |
| neutrals / wildlands            | not translated                 | map content                               |
| frame / band / trim (map border) | Cornice / Fascia / Bordino | |
| points / rhumb lines / fleur-de-lis (compass rose) | Punte / Lossodromie / Giglio | |

## Politics, military, economy

| English                  | Italian                     | Note                              |
| ------------------------ | --------------------------- | --------------------------------- |
| ally / enemy / neutral   | alleato / nemico / neutrale |                                   |
| at war / war             | in guerra / guerra          |                                   |
| diplomacy / relation     | diplomazia / relazione      |                                   |
| province / county / duchy | provincia / contea / ducato | use the English-neutral “provincia” for province |
| market                   | mercato                     |                                   |
| good / goods             | merce / merci               |                                   |
| production / trade       | produzione / commercio      |                                   |
| treasury                 | tesoro                      |                                   |
| tax / sales tax / poll tax | tassa / imposta sulle vendite / imposta di capitazione |                   |
| military / regiment      | militare / reggimento       |                                   |
| battle                   | battaglia                   |                                   |
| unit                     | unità                       |                                   |
| journey                  | viaggio                     |                                   |
| transport                | trasporto                   |                                   |
| iceberg / glacier        | iceberg / ghiacciaio        |                                   |
| preset                   | preset                      | kept as the loanword              |
| default                  | predefinito                 |                                   |
| prosperity / living standards | prosperità / tenore di vita |                                   |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | misero / indigente / povero / modesto / benestante / prospero / agiato / opulento / splendido / impareggiabile |  |
| consumption / need / want | consumo / bisogno / desiderio |                                   |
| product (economy) / townspeople / rural people | prodotto / cittadini / contadini |                                   |
| exports / imports / trade balance | esportazioni / importazioni / bilancia commerciale |                                   |
| inequality / tax burden  | disuguaglianza / pressione fiscale |                                   |
| sector: rural / manufacturing / trade | campagna / mestieri / commercio |                                   |
| economy type: agrarian / artisan / mercantile | agraria / artigiana / mercantile |                                   |

## Interface

| English          | Italian              | Note                                              |
| ---------------- | -------------------- | ------------------------------------------------- |
| tab              | scheda               |                                                   |
| dialog / window  | finestra             |                                                   |
| layer            | livello              |                                                   |
| style            | stile                |                                                   |
| options          | opzioni              |                                                   |
| save / load      | salva / carica       |                                                   |
| export / import  | esporta / importa    |                                                   |
| undo / redo      | annulla / ripeti     |                                                   |
| apply            | applica              |                                                   |
| cancel           | annulla              | the action; “Chiudi” for closing a window         |
| close            | chiudi               | “Chiudi” for a window or dialog; context `distance` for the measure “vicino” |
| view-only        | sola lettura         |                                                   |

## Climate

| English          | Translation         |
| ---------------- | ------------------- |
| Climate Editor   | Editor del clima    |
| World Editor     | Editor del mondo    |
| prevailing winds | Venti dominanti     |
| monsoon          | Monsone             |
| gyre             | Vortice oceanico    |
| anomaly          | Anomalia            |
| wind force       | Forza del vento     |
