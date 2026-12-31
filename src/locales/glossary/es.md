# Spanish glossary

Terms every `es.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- Neutral Spanish for both Spain and Latin America: no _vosotros_, no regionalisms (_ordenador_ /
  _computadora_ are avoided by wording around them).
- Address the user with **tú**: “¿Seguro que quieres eliminar el poblado?”.
- Buttons and menu items take the infinitive: “Guardar mapa”, “Eliminar todo”.
- Tooltips take the imperative: “Haz clic para editar el poblado”, “Haz clic para ordenar por …”.
- Questions and exclamations open with ¿ and ¡. Quotes are «…».
- Capitalize only the first word of a label: “Editor de culturas”, not “Editor de Culturas”.
- **Estado** (the polity) is always capitalized, so it is never read as “state, condition”.
- Keys are named as on Spanish keyboards: Ctrl, Mayús, Alt, Supr, Intro, Esc, Espacio.
- Brand and product names stay: Azgaar, Armoria, Dropbox, Discord.
- The product names are translated: “Generador de Mapas de Fantasía”, in full “Generador de Mapas de Fantasía de Azgaar”; the assistant is “Asistente de Azgaar”.

## Map

| English                         | Spanish                               | Note                                   |
| ------------------------------- | ------------------------------------- | -------------------------------------- |
| map                             | mapa                                  |                                        |
| burg                            | poblado (m.)                          | any settlement, from hamlet to capital |
| capital                         | capital                               |                                        |
| port                            | puerto                                |                                        |
| state                           | Estado                                | capitalized                            |
| province                        | provincia                             |                                        |
| culture                         | cultura                               |                                        |
| development / era               | desarrollo / época                    | a people's technology level, 0–100     |
| religion                        | religión                              |                                        |
| namesbase                       | base de nombres (pl. bases de nombres) | the Tools button is “Nombres”         |
| heightmap                       | mapa de alturas                       | the layer is “Alturas”                 |
| template (heightmap)            | plantilla                             |                                        |
| cell                            | celda                                 |                                        |
| grid                            | cuadrícula                            |                                        |
| seed                            | semilla                               |                                        |
| biome                           | bioma                                 |                                        |
| feature (island, lake…)         | accidente geográfico                  | “elemento” where the context is clear  |
| continent / island / isle       | continente / isla / islote            |                                        |
| lake / sea / ocean / gulf       | lago / mar / océano / golfo           |                                        |
| coastline / coast / shore       | línea de costa / costa / orilla       |                                        |
| river / source / mouth          | río / nacimiento / desembocadura      |                                        |
| route / road / trail / sea lane | ruta / camino / sendero / ruta marítima |                                      |
| elevation, height / depth       | altitud, altura / profundidad         |                                        |
| precipitation                   | precipitación                         |                                        |
| temperature                     | temperatura                           |                                        |
| population / rural / urban      | población / rural / urbana            |                                        |
| relief                          | relieve                               |                                        |
| hachures                        | líneas de achurado                    |                                        |
| relief pool / relief rule       | conjunto de relieves / regla de relieve |                                      |
| marker                          | marcador                              |                                        |
| label / added label             | rótulo (m.) / rótulo añadido          | never _etiqueta_, that is a tag        |
| label group                     | grupo de rótulos                      |                                        |
| tag                             | etiqueta                              |                                        |
| zone                            | zona                                  |                                        |
| emblem / coat of arms           | emblema / escudo de armas             |                                        |
| heraldic / picture emblem       | emblema heráldico / emblema ilustrado |                                        |
| charge / tincture / field       | mueble / esmalte / campo              | heraldic terms                         |
| division / ordinary             | partición / pieza honorable           |                                        |
| note / legend                   | nota / leyenda                        |                                        |
| submap                          | submapa                               |                                        |
| neutrals / wildlands            | not translated                        | map content                            |
| frame / band / trim (map border) | Marco / Banda / Ribete | |
| points / rhumb lines / fleur-de-lis (compass rose) | Puntas / Rumbos / Flor de lis | |

## Politics, military, economy

| English                          | Spanish                                 |
| -------------------------------- | --------------------------------------- |
| diplomacy                        | diplomacia                              |
| ally / enemy / vassal / suzerain | aliado / enemigo / vasallo / soberano   |
| state form                       | forma de Estado                         |
| military / regiment              | ejército / regimiento                   |
| army / fleet / navy              | ejército / flota / armada               |
| unit (military)                  | unidad                                  |
| battle / attacker / defender     | batalla / atacante / defensor           |
| journey / segment / stay         | viaje / tramo / estancia                |
| transport type                   | medio de transporte                     |
| market                           | mercado                                 |
| good / goods                     | mercancía / mercancías                  |
| raw / manufactured good          | materia prima / producto manufacturado  |
| recipe                           | receta                                  |
| production                       | producción                              |
| stock                            | existencias                             |
| demand / supply                  | demanda / oferta                        |
| deal / trade                     | transacción / comercio                  |
| treasury                         | tesoro                                  |
| sales tax / poll tax             | impuesto sobre las ventas / capitación  |
| prosperity / living standards    | prosperidad / nivel de vida             |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | mísero / indigente / pobre / modesto / holgado / próspero / acomodado / opulento / espléndido / sin par |
| consumption / need / want        | consumo / necesidad / antojo            |
| product (economy) / townspeople / rural people | producto / habitantes de los poblados / campesinos |
| exports / imports / trade balance | exportaciones / importaciones / balanza comercial |
| inequality / tax burden          | desigualdad / carga fiscal              |
| sector: rural / manufacturing / trade | campo / oficios / comercio              |
| economy type: agrarian / artisan / mercantile | agraria / artesana / mercantil          |

## Interface

| English                          | Spanish                                 |
| -------------------------------- | --------------------------------------- |
| layer                            | capa                                    |
| style / style element            | estilo / elemento de estilo             |
| preset                           | preajuste                               |
| options / settings               | opciones / configuración                |
| tools / editor / overview        | herramientas / editor / resumen         |
| generate / regenerate            | generar / regenerar                     |
| lock / unlock                    | bloquear / desbloquear                  |
| undo / redo                      | deshacer / rehacer                      |
| toggle (a layer)                 | mostrar u ocultar                       |
| save / load                      | guardar / cargar                        |
| download / upload                | descargar / subir                       |
| export / import                  | exportar / importar                     |
| icon / icon set                  | icono / conjunto de iconos              |
| custom icon / icon library       | icono personalizado / biblioteca de iconos |
| glyph                            | glifo                                   |
| brush                            | pincel                                  |
| opacity / stroke / fill          | opacidad / trazo / relleno              |
| scale bar / compass rose         | barra de escala / rosa de los vientos   |
| Azgaar Assistant                 | Asistente de Azgaar                     |
| chat / proposal / tier           | chat / propuesta / nivel                |
| guest / member / key             | invitado / miembro / clave              |
| provider                         | proveedor                               |
| view-only                        | solo lectura                            |

## Climate

| English          | Translation        |
| ---------------- | ------------------ |
| Climate Editor   | Editor de clima    |
| World Editor     | Editor de mundo    |
| prevailing winds | Vientos dominantes |
| monsoon          | Monzón             |
| gyre             | Giro oceánico      |
| anomaly          | Anomalía           |
| wind force       | Fuerza del viento  |
