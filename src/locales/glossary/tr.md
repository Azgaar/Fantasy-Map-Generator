# Turkish glossary

Terms every `tr.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- Address the user with **sen** only implicitly (verb forms); avoid pronouns: “Yerleşimi düzenlemek için tıkla”, “… silmek istediğine emin misin?”.
- Buttons and menu items take the bare noun or verb stem: “Haritayı kaydet”, “Tümünü kaldır”.
- Tooltips are a short imperative (“tıkla”) or a noun phrase.
- Quotes are “…”. Keys keep Latin names: Ctrl, Shift, Alt, Enter, Esc, Space.
- Brand and product names stay: Azgaar, Armoria, Dropbox, Discord.
- The product names are translated: “Fantezi Harita Oluşturucu”, in full “Azgaar'ın Fantezi Harita Oluşturucusu”; the assistant is “Azgaar Asistanı”.
- Turkish is agglutinative: a placeholder inside a sentence gets no suffix; reword so none is needed.

## Map

| English                    | Turkish                    | Note                                |
| -------------------------- | -------------------------- | ----------------------------------- |
| map                        | harita                     |                                     |
| burg                       | yerleşim                   | any settlement                      |
| capital                    | başkent                    |                                     |
| port                       | liman                      |                                     |
| state                      | devlet                     |                                     |
| province                   | eyalet                     |                                     |
| culture                    | kültür                     |                                     |
| development / era          | gelişmişlik / çağ          | a people's technology level, 0–100  |
| religion                   | din                        |                                     |
| namesbase                  | isim tabanı                |                                     |
| heightmap                  | yükseklik haritası         | the layer is “Yükseklik”            |
| template (heightmap)       | şablon                     |                                     |
| cell                       | hücre                      |                                     |
| grid                       | ızgara                     |                                     |
| seed                       | tohum                      |                                     |
| biome                      | biyom                      |                                     |
| feature (island, lake…)    | coğrafi öğe                |                                     |
| continent / island / isle  | kıta / ada / adacık        |                                     |
| lake / sea / ocean / gulf  | göl / deniz / okyanus / körfez |                                 |
| coastline / coast          | kıyı çizgisi / kıyı        |                                     |
| river / source / mouth     | nehir / kaynak / ağız      |                                     |
| route / road / trail       | rota / yol / patika        |                                     |
| elevation / depth          | yükseklik / derinlik       |                                     |
| sea level                  | deniz seviyesi             |                                     |
| precipitation              | yağış                      |                                     |
| temperature                | sıcaklık                   |                                     |
| population / rural / urban | nüfus / kırsal / kentsel   |                                     |
| area                       | alan                       |                                     |
| relief                     | kabartma                   |                                     |
| relief pool / relief rule  | kabartma havuzu / kabartma kuralı |                              |
| contours / hachures        | eş yükselti eğrileri / tarama çizgileri |                        |
| marker                     | işaretçi                   |                                     |
| label / label group        | etiket / etiket grubu      |                                     |
| zone                       | bölge                      |                                     |
| emblem, COA                | arma                       |                                     |
| charge / tincture / field  | şekil / renk (armacılık) / zemin |                               |
| shield                     | kalkan                     |                                     |
| note / legend              | not / açıklama             |                                     |
| submap                     | alt harita                 |                                     |
| neutral lands              | tarafsız topraklar         |                                     |
| expansionism               | yayılmacılık               |                                     |
| deity / believers          | tanrı / inananlar          |                                     |
| folk / organized religion  | halk dini / örgütlü din    |                                     |
| cult / heresy              | tarikat / sapkınlık        |                                     |
| frame / band / trim (map border) | Çerçeve / Şerit / Kenar süsü | |
| points / rhumb lines / fleur-de-lis (compass rose) | Kollar / Kerte hatları / Zambak | |

## Politics, military, economy

| English                      | Turkish                  |
| ---------------------------- | ------------------------ |
| diplomacy / relations        | diplomasi / ilişkiler    |
| ally / neutral / enemy       | müttefik / tarafsız / düşman |
| suspicion / rival            | şüphe / rakip            |
| vassal / suzerain            | vasal / egemen devlet    |
| military / regiment          | ordu (güçler) / alay     |
| army / fleet                 | kara ordusu / donanma    |
| unit (military)              | birlik                   |
| unit (measure)               | birim                    |
| battle / attacker / defender | savaş / saldıran / savunan |
| journey / segment / stay     | yolculuk / etap / konaklama |
| transport type               | ulaşım türü              |
| market                       | pazar                    |
| good / goods                 | mal / mallar             |
| raw / manufactured good      | hammadde / mamul         |
| recipe / ingredient          | tarif / bileşen          |
| production                   | üretim                   |
| stock                        | stok                     |
| demand                       | talep                    |
| deal / trade                 | işlem / ticaret          |
| price / base price           | fiyat / taban fiyat      |
| wealth / gross product       | zenginlik / gayrisafi hasıla |
| treasury                     | hazine                   |
| sales tax / poll tax         | satış vergisi / kafa vergisi |
| prosperity / living standards | refah / yaşam düzeyi         |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | perişan / yoksul / fakir / mütevazı / rahat / bereketli / varlıklı / debdebeli / görkemli / eşsiz |
| consumption / need / want    | tüketim / ihtiyaç / istek    |
| product (economy) / townspeople / rural people | ürün / kasabalılar / köylüler |
| exports / imports / trade balance | ihracat / ithalat / ticaret dengesi |
| inequality / tax burden      | eşitsizlik / vergi yükü      |
| sector: rural / manufacturing / trade | kırsal / zanaatlar / ticaret |
| economy type: agrarian / artisan / mercantile | tarımsal / zanaatkâr / tüccar |
| tariff / embargo             | tarife / ambargo         |
| carriage / decima            | nakliye / desima         |
| market license / margin      | pazar ruhsatı / marj     |
| upkeep / corruption          | iaşe / yolsuzluk         |
| crown lands                  | taç toprakları           |

## Interface

| English                      | Turkish                  |
| ---------------------------- | ------------------------ |
| layer                        | katman                   |
| style / style element        | stil / stil öğesi        |
| preset                       | hazır ayar               |
| options / settings           | seçenekler / ayarlar     |
| tools / editor / overview    | araçlar / düzenleyici / genel bakış |
| chart / hierarchy            | grafik / hiyerarşi       |
| generate / regenerate        | oluştur / yeniden oluştur |
| lock / unlock                | kilitle / kilidi aç      |
| undo / redo                  | geri al / yinele         |
| toggle                       | aç/kapat                 |
| save / load                  | kaydet / yükle           |
| download / upload            | indir / karşıya yükle    |
| export / import              | dışa aktar / içe aktar   |
| icon / custom icon           | simge / özel simge       |
| custom                       | özel                     |
| brush                        | fırça                    |
| opacity / stroke / fill      | opaklık / çizgi / dolgu  |
| scale bar / compass rose     | ölçek çubuğu / pusula gülü |
| ruler                        | cetvel                   |
| preview                      | önizleme                 |
| zoom / pan                   | yakınlaştırma / kaydırma |
| Azgaar Assistant             | Azgaar Asistanı          |
| chat / provider / API key    | sohbet / sağlayıcı / API anahtarı |
| view-only                    | salt görüntüleme         |

## Climate

| English          | Translation       |
| ---------------- | ----------------- |
| Climate Editor   | İklim düzenleyici |
| World Editor     | Dünya düzenleyici |
| prevailing winds | Hâkim rüzgârlar   |
| monsoon          | Muson             |
| gyre             | Girdap            |
| anomaly          | Anomali           |
| wind force       | Rüzgâr kuvveti    |
