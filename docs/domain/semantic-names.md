# Semantic names

A burg, state, province, river or lake is named in two steps. First the generator decides what the name **means**, such as "birch town" or "Eadric's farm", from what the map holds at that place. Then the culture's name base **says it its own way**: Birkton in English, Berezin in Ruthenian. The first result is stored as `meaning`, the second as `name`.

Since the meaning is kept apart from any language, a name can be said in any other name base, and the Burg Editor shows what a name means.

- Writing a name base's words is covered by the [Names wiki page](../wiki/Names.md#teaching-a-base-its-words).
- Building a base from historical statistics is covered [below](#preparing-a-name-base).
- Field by field data is in the [data model](../architecture/data-model.md#name-meanings).
- The design history is in the [PRD](../prd/semantic-names.md). Where the two differ, this page describes the code.

```mermaid
flowchart LR
    place["The place<br/><i>birch forest, a town</i>"] -- Toponyms --> meaning["Meaning<br/><i>birch + town</i>"]
    meaning -- Meanings.render --> english["English<br/><i>Birkton</i>"]
    meaning -- Meanings.render --> ruthenian["Ruthenian<br/><i>Berezin</i>"]
    meaning -- Meanings.gloss --> gloss["Gloss<br/><i>Birch Town</i>"]
```

## Terms

| Term        | What it is                                                                         | Example                             |
| ----------- | ---------------------------------------------------------------------------------- | ----------------------------------- |
| Concept     | A word of a closed vocabulary. Its English word is its id                          | `town`, `black`, `ford`             |
| Proper root | A name with no concept behind it: a person, a river, another burg. Marked with `~` | `~Eadric`                           |
| Pattern     | The shape of a meaning: which slots it has                                         | `owner-generic`                     |
| Meaning     | A pattern with its slots filled, and the base it was coined in                     | `owner-generic: ~Eadric, farm`      |
| Gloss       | A meaning read in plain English                                                    | Eadric's Farm                       |
| Form        | How a name base writes a concept inside a name. Not a dictionary word              | `+ton`, `^sk`, `novo+`              |
| Template    | How a name base lays a pattern out                                                 | `{root}s{generic}`                  |
| Sound rule  | A regex rewrite a base applies where parts meet                                    | `ts+sk` becomes `tsk`               |
| Rendering   | Meaning plus name base gives a name                                                | `new, town` in English gives Newton |

Concepts come in five kinds:

| Kind         | What it is                 | Examples                        |
| ------------ | -------------------------- | ------------------------------- |
| `settlement` | What a burg is by its size | city, town, village, hamlet     |
| `generic`    | What stands at a place     | ford, hill, wood, harbour, keep |
| `modifier`   | What the place is like     | new, black, oak, wolf, king     |
| `numeral`    | How many there are         | three, seven                    |
| `land`       | What a state is            | land, realm, march, isles       |

Concept words and glosses stay in English in every interface language, as in the CSV and for the Assistant: a gloss joins bare words, which most languages would have to make agree.

## Elements

| Element                             | Code                                                                                            | Persisted state                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------- |
| Concepts, their fit and weight      | [data/name-concepts.ts](../../src/data/name-concepts.ts)                                        | nothing                            |
| Patterns: slots, gloss, templates, weight | [data/name-patterns.ts](../../src/data/name-patterns.ts) | nothing |
| Rules shared by every base, letters that stand in for others, the shared lexicon | [data/name-rules.ts](../../src/data/name-rules.ts) | nothing |
| Name bases, one per file            | [data/name-bases/](../../src/data/name-bases/)                                                  | `options.map.nameBases`: edited and custom ones |
| What a place offers a name, and the concepts that fit it best | `Sites` ([sites.ts](../../src/model/society/names/sites.ts)) | nothing |
| Picking a meaning, and what names each kind of place: its culture, the names it may not repeat, its random sequence | `Toponyms` ([toponyms-generator.ts](../../src/model/society/names/toponyms-generator.ts))       | `meaning` and `name` on the entity |
| Rendering and gloss                 | `Meanings` ([meanings.ts](../../src/model/society/names/meanings.ts))                           | nothing                            |
| A base's forms and templates        | `Lexicon` ([lexicon.ts](../../src/model/society/names/lexicon.ts))                              | nothing                            |
| Sound rules                         | `SoundRules` ([sound-rules.ts](../../src/model/society/names/sound-rules.ts))                   | nothing                            |
| Foreign names                       | `Appropriation` ([appropriation.ts](../../src/model/society/names/appropriation.ts))            | nothing                            |
| The written form of base data       | `NameNotation` ([notation.ts](../../src/model/society/names/notation.ts))                       | nothing                            |
| The bases: listed, loaded, edited, and what each inherits | `NameBases` ([name-bases.ts](../../src/model/society/names/name-bases.ts)) | edited and custom bases in `options.map.nameBases` |
| Proper names off a base's lists: places, waters, persons, peoples | `Names` ([names-generator.ts](../../src/model/society/names/names-generator.ts)) | nothing |
| What a list of names sounds like: chains, cuts, endings | `Corpora` ([corpora.ts](../../src/model/society/names/corpora.ts)) | nothing |
| Renaming, in any base | `NameEditor` ([name-editor.ts](../../src/controllers/society/name-editor.ts)) | `name` and `meaning` through the model's `setName` |
| The model that stores each kind of place's name | `NAMED_MODELS` ([named-places.ts](../../src/controllers/society/named-places.ts)) | nothing |
| Types                               | [types/names.ts](../../src/types/names.ts)                                                      |                                    |

## Patterns

Ten patterns, fixed, because every name base must be able to render every one. The names below are real output and change when a base's data changes.

| Pattern            | Slots                         | Gloss         | English     | Ruthenian       | Used for                     |
| ------------------ | ----------------------------- | ------------- | ----------- | --------------- | ---------------------------- |
| `proper`          | root                          | Aldwick       | Aldwick     | Aldvik          | river, lake                  |
| `feature`          | generic                       | The Ford      | Ford        | Brod            | burg                         |
| `modifier-generic` | modifier, generic             | New Town      | Newton      | Novgorod        | burg, river, lake, island    |
| `owner-generic`    | root, generic                 | Eadric's Town | Eadricswick | Eadrikov        | burg, lake, island           |
| `generic-of`       | generic, root                 | Mouth of Exe  | Exmouth     | Ekseskoye Ustye | burg                         |
| `compound`         | modifier, generic, settlement | Red Hill City | Redhill     | Chervonoholmye  | burg                         |
| `relative`         | modifier, root                | New Barton    | New Barton  | Novyi Barton    | burg, colony province        |
| `description`      | modifier                      | Black         | Black       | Chernyi         | sea                          |
| `root-land`        | root, generic                 | Land of Frank | Frankland   | Frankia         | state, province, continent   |
| `modifier-land`    | modifier, generic             | East Realm    | East Realm  | Vostochnia      | state, province, continent   |

A numeral stands in the modifier slot: `modifier-generic: three, tower` gives Three Towers and Tri Vezhi.

## What gets a meaning

| Entity   | Named in                                 | Base it is coined in                         | What it says                                                                                    |
| -------- | ---------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Capital  | `Burgs.generate`                         | its culture's                                | as a burg; it is always a `city`                                                                |
| Burg     | `Burgs.specify`, once its group is known | its culture's                                | always a meaning, see below                                                                     |
| State    | `States.generate`                        | its culture's                                | a land around a root or a modifier, never a bare name                                           |
| Province | `Provinces.generate`                     | the local culture's; a colony's, its state's | its burg's meaning, or a land as a state is; a colony is new + its state's or a province's name |
| River    | `Rivers.specify`, before burgs           | the culture's at its mouth                   | half are proper names, off the base's list of waters; half say what the water looks like        |
| Lake     | `Features.defineNames`, before burgs     | the culture's on its shore                   | as a river, or after a person                                                                   |
| Island   | `Features.defineNames`, before burgs     | the culture's on its first cell              | an island like something, or someone's; a continent is named as a state is                      |
| Sea      | `Features.defineNames`                   | Human Generic (`NameBases.sea`), no culture's | a describing word or the map side it lies on; the noun (sea, gulf, ocean) is its subtype        |

Rivers and lakes are named before burgs so a burg can be named after them. States are named after capitals, so capitals are named first; the states take their names once they have expanded. A religion that needs a burg's name before the burg has one names it on the spot (`Toponyms.nameOf`); that name says nothing of the burg's size.

Routes, markers and religions have no meanings. A sea belongs to no culture, so its meaning is never appropriated or regenerated with one, but the Name Editor says it in any base. Gods, founders of religions, merchant houses and travellers bear personal names of their culture's base (`Names.getCulturePerson`), a woman's as often as a place's founder does; among gods women are halfway from there to a half (`Names.getCultureDeity`), and a culture with no name of its own, as in the Random set, is called by a stem with an English -ian ending (`Names.getPeople`): Skar is Skarian, Kefla Keflan, Toledo Toledan, Italy Italian.

### Lands and islands

A state, a province not named after its burg and a continent are lands, and an island is an island: none of them is named like a town. `Toponyms.coinLand` draws `root-land` or `modifier-land` by the base's weights and ends the name in a land word of the base, the state suffixes:

- **The root** is a person (`FOUNDED`, 40%) or a people. A people's name is a stem, the start of a place name cut before the ending that makes it a town (`Names.getStem`): Heibach gives Heib. A stem closes in consonants the base's names close in, so Waldbach gives Wald, not Waldb. One state in five takes the person or the river its capital is named after. One in ten of the other draws of a state's root takes its own people, its culture's name without an English ending (`OWN_PEOPLE`): Siyamrat, Anglands; no two states are named after one people.
- **The suffix** is a form of a land concept. `land` leads, and holds most of a base's suffixes: German -land; French -ogne, -agne, -aine; Finnish -maa; Korean -ryeo, -ra. `realm` (-reich, -guk), `march` (-mark), `domain` and `country` (-gau) add some by the land's size; `coast` and `isles` ask for the place. A suffix that stands after a name only is a template of `root-land`, which may leave the land word out: `{root}ien` gives Frankien, and there is no Altien. A land word with only standalone forms (Regnum, Marca) is skipped, so no state is the Kingdom of Regnum. Such words stay for names translated from other bases.
- **Size leans on the name** (`LAND_SITES`, `BIG_DESCRIBED`). A big land, one of a kingdom's or an empire's area, is more often a `realm` and seldom a `march`, `domain` or `country`, and is named after a person or a people: a describing word tells what the capital stands by, which suits a duchy. A small land leans the other way, and a province is small. States are therefore named once they have expanded (`States.getLandSize`). A name is never changed when a state grows or shrinks. A word of one size goes on the line of that size, not on `land`, or it ends any land's name.
- **A long name is drawn again** (`LAND_LENGTH`, 10 letters in a word), a few times, and the shortest is kept. A state named after a long river needs no land word: Platvliet, not Platvlietsland. A person's or a people's name never stands alone.
- **No two lands share a name.** A new state or province repeats no state, province or burg; a province may take its own burg's name (`BURG_NAMED`, 35%), if no land has it.
- **The map** is named as a big land in a base of one of its cultures (`Toponyms.mapName`).
- **No suffix ends a town.** A base's land suffixes are kept apart from its settlement endings, and a test checks it.

## How a burg's meaning is picked

`Toponyms.burg(burg)` does this:

1. **Read the site.** `Sites.read` turns the map into tags with a strength: `port`, `coast`, `lake`, `island`, `stream`, `river`, `mouth`, `hill`, `mountain`, `plain`, `forest`, `marsh`, `desert`, `cold`, `hot`, `ore`, `big`, `small`, `capital`, `citadel`, `walls`, `temple`, a side of the map, and `nomadic`. A burg is named once its population, citadel, walls, temple and group are known: a city is `big`, a village or a hamlet `small`. A capital, named before them, stands in for a citadel and walls, and its placement score for its size. The culture type raises its own tags: Naval the coast, Highland the hills.
2. **Find what the name can build on.** The settlement type from the burg's group, a landmark the place stands out for, the lie of the land, the river or lake it stands by, and a named burg of the same culture nearby.
3. **Draw a pattern** by the base's weights, from the patterns the place supports. No river or lake nearby means no `generic-of`; no neighbour means no `relative`.
4. **Fill the slots.** A concept is drawn by how well it fits the site times how common it is in real names. Commonness counts squared, so a few words such as `new`, `old` and `ford` name many places and most words few, as in real names.
5. **Render and check.** The name must be free on the map, within the base's length, and say the whole meaning. If not, other forms of the same meaning are tried, then another meaning, up to 12 times. A burg nothing fits takes a generated proper name.

Three rules shape the result:

- **Most names end in what the burg is.** In 85% of draws (`settled`; English sets 65%) the generic slot is the burg's settlement type. So `birch` gives Bircham for a city, Birkton for a town, Birchton for a village and Birchrest for a hamlet. The rest are named for what stands there: a ford, a hill, a wood.
- **A concept never contradicts the place.** `harbour` asks for the `port` tag, `mouth` for a river mouth or a confluence, `mine` for ore. A concept with no tag fits anywhere, but weakly.
- **A good made at the place is favoured**, where its name is a concept: a burg on salt is likelier to be a salt town.

The burg group maps to a settlement concept by name: `capital` and `city` to `city`, `town`, `village`, `hamlet`, `fort`, `monastery` to `abbey`, `caravanserai` to `camp`, `trading_post` to `market`. A custom group goes by its size limits (`settlementOf`).

## How a meaning becomes a name

`Meanings.render(meaning, baseId)` does this:

1. **Draw a template** for the pattern by its weight: `{modifier}{generic}` or `{modifier} {generic}`. A template may leave out what the burg is by its group, as `{root}` does for a town named after its river; a land may go unsaid too, as in `{root}ia`. It never leaves out a name or what stands at the place.
2. **Draw a form for each concept** by weight, from the forms that may stand where the template puts them. A suffix needs a stem or a proper name before it, a describing word takes the gender of its noun, and a place word that describes another joins it: Fordhall, never Ford Hall.
3. **Join the parts** with `+` between and run the sound rules: `exe+mouth` becomes Exmouth. Every word then takes a capital, but the base's `joining` words between two others: Pont-sur-Moselle, Puebla de Sanabria. The shared rules of [name-rules.ts](../../src/data/name-rules.ts) are what every language's names need: no letter three times in a row, a short ending that takes the place of a part's last vowels and one letter where two of a kind meet. A base's own join rules run first, so one that removes the `+` keeps the shared ones off that join.
4. **Shorten a name that is too long**: shorter forms, then roots clipped at a syllable (`Corpora.cut`: three letters at least, closing as the base's names do), then no modifier. Another place's name, as in New Barton, is never clipped. Each word may be as long as the base allows, the whole name twice that.

A part that repeats the one before it, Harlan-land or Barley-ley, makes a name that is not whole, and so does a root clipped to less than two thirds, Ana of Anahita: generation draws another. A name is never an ending alone: where giving up the modifier would leave Ni of a Swahili pine hamlet, the long name stays.

Every draw is seeded by the base, the pattern, the tokens and the salt. The same meaning and base give the same name on every call, in every session.

**Salt** re-rolls the draw. `new, town` in Ruthenian is Novgorod with no salt and Novogorod with salt 2. Generation sets a salt only when the first rendering will not do: it is taken, too short or cut.

### Appropriation

A people takes a foreign name over whole and bends it until it sounds like a name of its own, the ending with the rest: Lipsko is Lipsku in German, Kraków Kracau, Dreždany Dresdan, Wrocław Wroclau. What the parts of the name mean plays no role. `Appropriation.adapt` does it, word by word:

1. **The base's `foreign` rules** run: Ruthenian `th => f`.
2. **The word is respelled** to the closest word that sounds native. Every change has a cost (`COSTS`): a letter for its nearest one (`NEAREST_LETTERS`), a vowel added, a letter dropped. So has every letter that comes strangely after the two before it, by the base's place names and, to a lesser part, its people and waters. The cheapest spelling is taken. The first letter is dear to change, the ending cheap, and a strange ending costs most: that is how an ending turns native.
3. **The base's word rules** run.

A name that already sounds native stays: Linden in German. There is no chance in it, and a word is worked out once per base. It is used for:

- a burg's or state's name when its culture changes, and the burgs' of a culture that takes another base (`Toponyms.nameIn`). Back in the base it was coined in, a name is what it was (`meaning.own`), even where it differs from what its meaning renders to;
- a river, a lake or another burg of another base, as the root of a burg's name (`Toponyms.borrow`);
- the person or river a capital is named after, as the root of its state's name in another base;
- what the Name Editor shows in a base the name was not coined in;
- the roots of a meaning said anew in another base (`Meanings.coinedIn`): the Name Editor does that when the meaning is edited or its name re-rolled with another base selected. The concepts are then translated, and the base becomes the meaning's `origin`. A base that extends the origin takes the roots as they are.

### Where forms come from

A base can render any concept. `Lexicon.formsOf` takes the first source that has the concept:

1. The base's own lexicon.
2. The lexicon of the base it `extends`.
3. The shared lexicon, which holds only `land: +ia`.
4. Forms coined from the base's place names: its commonest endings for settlements and places, and words off its Markov chain for the rest. They depend on the base's place names and sound rules alone, so writing a concept moves no other's coined forms.

The rules the forms were written for come with them. A base that extends another takes, for each purpose it writes no rules for, the rules of the nearest base that does (`NameBases.rulesOf`): word rules, join rules (with those that have a chance and those for long names), counting rules and rules for foreign names. A new base keeps its own doubled letters and joins parts as the base it extends does.

English, Ruthenian, German, French, Dutch and Nordic are written in full, against counts of their historical place names. Human Generic extends English and rewrites what makes it high fantasy, see [below](#human-generic). Every other real-world base writes its real place-name words and, where describing words agree, a grammar, for every place and describing word that names often draw: `new, town` is Neuhausen in German, Neuvy in French, Castiglione Nuovo in Italian, Nowabad in Persian, Mji Mpya in Swahili. Halfling extends English the same way. The other fourteen fantasy bases write an invented tongue for the same concepts. Some are written after published word lists: Sindarin and Quenya (Eldamo), Valyrian and Dothraki (the Language Creation wiki of Peterson's languages), Dovahzul (UESP), Orc (the Black Speech, with fan-made words) and Celestial (Dee's Enochian). A base says in its `description` what it is made of. A Sindarin describing word is softened after its noun, Caras Galen; a Valyrian one agrees with it, Zobrior Blenon; Dothraki puts the noun first, Vaes Sash. Dwarven takes Tolkien's words where he left them. The famous places and persons of the tales are left out. What a base leaves out is coined from its place names: the commonest endings of the corpus for a settlement, a word off its Markov chain for the rest. A base the user adds starts with no words, so its names sound native but mean nothing a speaker would know until its Lexicon tab is written. A base that writes two thirds of the places is a real language: generation draws only concepts it writes (`Lexicon.spoken`), so that no coined word stands among real ones. Its coined forms serve names translated from other bases alone. Those seven, Dwarven, Giant and Goblin are over that share too; the other fantasy bases stay under it on purpose, since a coined word fits an invented tongue. No word is coined that the base has written or coined already, as far as its corpus has short words to spare. A coined form is stable: the same concept always gets the same form in a base.

## Name and meaning are independent

`name` and `meaning` are separate fields and neither overwrites the other. The user may type any name, so a name can differ from what its meaning renders to. Nothing re-renders a name silently. These actions offer the new name and wait for a yes:

| The user changes            | Offer                                      | Code                 |
| --------------------------- | ------------------------------------------ | -------------------- |
| A burg's or state's culture | Appropriate: the whole name [appropriated](#appropriation); Regenerate: a new meaning and name in the new base; Random: either, half and half | `Toponyms.renameIn`    |
| A culture's name base       | the same for all unlocked places the culture names: burgs, states, provinces, rivers, lakes and islands, Random choosing for each | `Toponyms.placesOf`, `Toponyms.renameIn` |
| A burg's group              | the same meaning ending in the new group, drawn the nearest to the old name; a respelled name is respelled again | `Toponyms.regrouped` |
| The name of a river, lake, burg, state or province, in the Name Editor | the new name for the places named after it: the burgs on the river or lake, the New Barton of a Barton, the colonies of a land | `Toponyms.renamedAfter` |

A culture of the same name base says the name as it is, so nothing is offered. A culture change opens one window (`offerNamesIn`): a newer change replaces it, keeping the base the name is still said in, and a change back to that base closes it. The names are worked out on the click. A group change offers its name in one window too.

A meaning whose root is another place's name keeps that place in `after`: the river or lake of a `generic-of` burg, the neighbour of a `relative` one, the land a colony is named after, the river a state takes from its capital. A place is offered the new name only while its root still says the old one and its name is what its meaning renders to; one renamed by hand keeps its name. A root typed in the Name Editor is no place's, and drops `after`.

Many burgs are renamed at once by `Burgs.regenerateNames`, which takes all the old names away first, so that no New Barton is named after a Barton about to lose its name.

A meaning records why the name was given and is not checked again: a town keeps "harbour" in its name after its port is removed.

A model's `setName` stores a name with its meaning. A rename that comes with no meaning (`rename`), from a CSV upload or the Assistant, stores a `proper` meaning in the base of the place (`Toponyms.properOf`): nobody sees the old one there to keep it true, and the name keeps the base it belongs to. Changing a culture or a group the same way renames nothing. A CSV may carry a meaning in its `Meaning` column, written as `owner-generic: ~Eadric, town` (`Meanings.write` and `read`): a changed cell is stored, coined in the base of the place's culture, and an untouched one counts as no meaning where the name changes. The Assistant sets one in the same notation, after the rename (`Toponyms.setMeaning`); both go through `Toponyms.setMeaningOf`, the one place a meaning is set without a name. A name that takes a foreign form is kept in `own` of its meaning, a proper name if it had none, until it comes back or the place is renamed.

A name with no meaning, from an old map or a place of no culture, is treated as a proper name of its culture's base (`Meanings.proper`). It can still be shown in other bases, where it is [appropriated](#appropriation).

## Where the user sees it

- **Name Editor**: the one place a name is typed. It renames a burg, state, province, river, lake or island, opened by the pencil beside the name or a click on the name in a table; the editors themselves show the name read-only, the Burg Editor with its gloss under it. The dialog edits the name, speaks it (the speaker shows inside the field on hover) and edits the meaning as a pattern and its words: a concept is selected from the words of its slot, a proper name is typed. _Custom_ is a `proper` meaning with a `gloss`, the meaning in the user's own words: `Meanings.gloss` reads it, and it is never rendered. Coining a new meaning or picking a pattern clears it. A name base picked there shows the name there, loaded then and not before, with one click to take it: the meaning's own name in its `origin`, the whole name [appropriated](#appropriation) in any other. One button says the same meaning another way (another `salt`), another coins a new meaning that fits the place, both in the picked base; with the first, or with an edit of the meaning, the name is coined anew there. Nothing is stored until Apply.
- **Names with no meaning** use the same dialog without the Meaning row: a route's or the neutral lands' name and a label's text.
- **Form and full name** of a state or province have a dialog of their own, opened from the Form column. It shows the name and the Name Editor shows the full name, each read-only with a pencil that stores the open dialog and opens the other.
- **Tools → Namesbase**: the Namesbases Overview lists the bases; the Namesbase Editor edits one on the tabs Names, Lexicon, Patterns and Rules, beside examples seeded so that an edit shows on them (`Toponyms.sample`).

## Using it in code

```ts
const { name, meaning } = Toponyms.burg(burg); // coin a meaning that fits the place, and its name
Meanings.render(Meanings.coinedIn(meaning, base), base.id); // the same meaning said anew in another base
Appropriation.adopt(name, base); // the name as another base's people say it
Meanings.gloss(meaning); // "Birch Town"
Meanings.read("feature: ford", baseId); // a meaning as a CSV writes it
Meanings.proper(burg.name, baseId); // a meaning for a name that has none
Toponyms.nameIn(burg, cultureId, origin); // its name in a culture's base and the meaning that keeps its own; undefined when it would not change
```

| To                                   | Do                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find why a place got its name        | Read its `meaning`: the pattern and tokens say what was picked. The editor shows the same as a gloss                                                                                                                                                                                                                                  |
| Add a concept                        | Add it to its kind in `name-concepts.ts` with the tags it `fits` and a `weight` from 1 to 10, which counts squared: a 10 is drawn a hundred times as readily as a 1. A place says on its line what else it is: `terrain` (a name of three parts may be built around it), `countable` (Three Towers), `water` (what a water is, not what a burg stands by) and the describing word it `implies` (no Stone Rock). Write its forms in `english.ts` and `ruthenian.ts`; a test fails without them. Other bases coin a form |
| Make a concept depend on the map     | Give it a tag in `fits`. For a new tag, add it to `SiteTag` and set it in `Sites.read`                                                                                                                                                                                                                                          |
| Change how often a pattern is coined | `weight` in `name-patterns.ts` for all bases, or `patterns.<pattern>.weight` in one base. 0 turns it off                                                                                                                                                                                                                        |
| Teach a base real words              | Follow [Preparing a name base](#preparing-a-name-base); the notation is on the [wiki page](../wiki/Names.md#teaching-a-base-its-words)                                                                                                                                                                                                |
| Add a pattern                        | `Pattern` type, a record in `data/name-patterns.ts`, a label in `PATTERN_LABELS` of `data/id-labels.ts`, and a branch in `Toponyms` that fills it                                                                                                                                                   |
| Give another entity a meaning        | Add `meaning?: Meaning` to it and a `setName` to its model, add its kind to `PlaceType` and a row to the place table in `Toponyms`, its model to `NAMED_MODELS`, and open `NameEditor.openPlace` from its editor |

## Preparing a name base

A base with real words is prepared against how the language really forms its place names. Ruthenian ([ruthenian.ts](../../src/data/name-bases/ruthenian.ts)) was prepared this way, against a count of Old Rus' place names of the 10th to 14th centuries by word-formation model, and is the example below. English ([english.ts](../../src/data/name-bases/english.ts)) followed, against counts of medieval English place names; where it taught something more, the step says so. German, French, Dutch and Nordic were then set against counted lists of period place names, see [step 1](#1-collect-the-statistics).

```mermaid
flowchart LR
    stats["Statistics<br/><i>models and shares</i>"] --> models["Models to patterns"]
    models --> lists["Lists<br/><i>places, waters, people</i>"]
    lists --> words["Lexicon, templates, rules"]
    words --> shares["Shares<br/><i>weights</i>"]
    shares --> measure["Measure on maps"]
    measure -- "a model is missing or far off" --> shares
```

### 1. Collect the statistics

Find a study that counts the language's place names of the period by how they are formed. For each model write down its share, its sub-types with their shares, and two or three real names. Note also what differs by the size of a settlement, how rivers are named, and how often a place is named after a woman.

Without the numbers a base gets the models its author remembers, not the ones the language uses.

Where no study counts the models, count them: a list of the places of the period, sorted by ending, gives the shares of the endings, the commonest whole names and the share of one-word names. English was set against such a count of the 14,300 places of Domesday Book in their modern spelling, with published figures for what a list cannot show: how many names hold a person's name, and how many of those a woman's.

| Base   | List counted                                                                                                                                   |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| French | CTHS Dictionnaire topographique, nine Loire and Berry départements: 6,000 places with a form dated by 1500                                     |
| Dutch  | Gysseling, Toponymisch woordenboek: 3,100 Dutch and Flemish places attested before 1226                                                        |
| Nordic | Rygh's Norske Gaardnavne (farms in medieval registers), Icelandic farms, Danish and Swedish parishes older than the Reformation: 22,000 places |
| German | Wikidata villages and towns of south-western Germany, cross-checked against those with a record before 1500: 17,000 places                    |

Before counting, take out what the language did not make in the period: names of another language it never absorbed (Walloon, Slavic, Sami, Finnish), later founded places (Frederiks-, polders, colonies) and later additions to an old name (French -sur-Loire, Norwegian nordre, merged A-B communes). Count the old head, not the addition.

### 2. Say each model with a pattern

The ten patterns are fixed, so a model becomes a pattern, a template and the forms of the base:

| Model in the statistics            | Example            | Pattern            | Written as                                            |
| ---------------------------------- | ------------------ | ------------------ | ----------------------------------------------------- |
| Possessive suffix on a person      | Kiev, Yaroslavl    | `owner-generic`    | `{root}{generic}`, settlement forms `^ov`, `^j`       |
| A founder's kin                    | Miloslavichi       | `owner-generic`    | `{root}{generic}`, village forms `^ichi`, `^ovichi`   |
| Suffix on a river's name           | Polotsk, Pinsk     | `generic-of`       | `{root}sk`                                            |
| A river's name as it is            | Moskva, Voronezh   | `generic-of`       | `{root}`                                              |
| A common word, also in the plural  | Brod, Luki         | `feature`          | words under the concept: `ford: Brod`, `meadow: Luki` |
| Prefix and suffix on a common word | Zalesye, Podgorye  | `feature`          | words under the concept: `wood: Zalesye`              |
| Describing word and noun in one    | Novgorod, Belgorod | `modifier-generic` | `{modifier}{generic}`, forms `nov*`, `+gorod`         |
| The same with a suffix of its own  | Beloberezhye       | `compound`         | `{modifier}{generic}'ye`, a rule for the join         |
| Two words                          | Novyi Torg         | `modifier-generic` | `{modifier} {generic}`                                |
| Told apart from a namesake         | Nizhniy Novgorod   | `relative`         | `{modifier} {root}`, `{root} {modifier}`              |

A model that cannot be written is first a question to the engine: can a template or a form be allowed more, for every base? A river's name as it is and a template's own suffix came this way. A model that still cannot be said is left out and noted, never forced into a pattern it does not fit. Ruthenian leaves out verb and noun names and names of a people in -ane.

Before writing a model as whole words, render a few meanings and see what the generator builds unaided. It puts a landscape word before a settlement ending by itself, `heath, town`, so English Morton, Clifton and Marston need only the combining forms `mor+`, `clif+` and `mars+` on the concept's line.

### 3. Fill the lists

- **Places**: real place names, spelled as the lexicon is. They feed the Markov chain and the forms coined for unwritten concepts. A word off the chain that puts three letters together as no name of the list does is walked anew, so a foreign name on the list lets foreign sounds in.
- **Waters**: rivers and lakes that sound native, are known and are short; Ruthenian keeps to 8 letters. Set `mode: "pick"` where the chain makes rough names of them.
- **People**: male and female names, in full. The lists name more than founders, so a list is never cut to change how often something is drawn. A share has a setting, see step 5.

### 4. Write the lexicon, templates and rules

The notation is on the [wiki page](../wiki/Names.md#teaching-a-base-its-words). The statistics say what to write:

- The endings a settlement of each size takes go to `city`, `town`, `village` and `hamlet`, weighted by their sub-shares.
- A word the statistics name as its own model goes under its concept as a word, as Zalesye does under `wood`.
- A rule is written for what real names do where parts meet: `yaroslav+j` becomes Yaroslavl, `bereg+'ye` becomes berezhye.
- A rule also keeps a model where real names have it. English `-ing-` cuts the founder to a syllable, `edwin+ing+ton` to Eddington, and stands only before the endings it has in real names; before any other the name takes `s`.
- A name too long is a rule's business before the engine clips it: `fishwater+bridge` becomes Fishwater Bridge.

### 5. Set the shares

| What the statistics give                   | Setting                            |
| ------------------------------------------ | ---------------------------------- |
| How common a model is                      | `patterns.<pattern>.weight`        |
| How a pattern is laid out                  | the weight after a template        |
| Which ending or word                       | the weight after a form            |
| Names that end in what the burg is         | `settled`                          |
| Women among the people places are named by | `patterns["owner-generic"].female` |

A weight is how often a pattern is tried, not its share of names. Ruthenian tries `feature` with a weight of 45 and gets 15% of names from it, since there are few such names and they are soon taken. So the shares are measured, not computed.

### 6. Measure on generated maps

Write a temporary scenario test beside the generator and delete it afterwards:

1. Generate several maps; six gave 5,400 burgs.
2. Set every culture's base to the one under review, then name rivers and after them burgs.
3. Keep the set of taken names per culture. One set for a map with a single base runs out of short names and hides the real shares.
4. Dump every name with its meaning and sort the names into the models of the statistics, by pattern and ending.

Then read fifty names of each model. Wrong agreement, doubled suffixes and clipped names show in the names, not in the shares. Look also at the longest names and at how many burgs fell back to a proper name; under 1% is fine.

```bash
CI=1 npm run test:scenarios -- toponyms
```

### 7. Tune, then stop

The base should resemble the statistics, not match them. It is done when every model appears and the large ones stand in the right order; two or three rounds of weights are enough. Ruthenian was left at this reading:

| Model             | Historical | Generated |
| ----------------- | ---------- | --------- |
| Suffix            | 55–70%     | 57%       |
| Two stems in one  | 10–15%     | 20%       |
| No affix          | 8–12%      | 12%       |
| Prefix and suffix | 5–10%      | 4%        |
| Two words         | 3–5%       | 6%        |

English, by choice with far fewer names in -ton and more fantasy endings (-haven, -hold, -crest, -watch) and owners' names (Alfred's Keep) than the count has:

| Share of names             | Domesday count | Generated |
| -------------------------- | -------------- | --------- |
| -ton, -ington              | 27%            | 8%        |
| -ley                       | 6%             | 7%        |
| -ham, -ingham              | 6%             | 6%        |
| -by                        | 4%             | 5%        |
| -ford                      | 4%             | 2%        |
| -field                     | 2%             | 2%        |
| Norse endings              | 7%             | 6%        |
| One word alone             | 3%             | 2%        |
| More than one word         | 23%            | 19%       |
| A person's name, of all    | 20–40%         | 27%       |
| A woman's, of those        | 5%             | 5%        |
| A river's name in the name | 2%             | 2%        |
| Fantasy ending or owner    | none           | 19%       |

#### Human Generic

Human Generic ([human-generic.ts](../../src/data/name-bases/human-generic.ts)) is English as high fantasy tells it, after the naming of Tolkien's Men and Martin's Westeros, with no statistics behind it. It extends English, so animals, trees, trades and numerals keep English's forms, and writes its own:

- **Describing words that stand apart or join**: `black`, `grey`, `iron`, so Black Keep and Greyhaven both happen. English writes them `black+`, start only.
- **Seats and fantasy endings**: cities in -haven, -gate, -hold, -fall and Landing; towns in Watch, Rest, Hold and Hall; forts in Keep, Hold, Castle; vales, hollows and dells.
- **Possessives**: `{root}'s {generic}` for founders, and words such as Storm's and Winter's.
- **Lands, not founders**: `modifier-land` outweighs `root-land` (Westlands, Iron Marches, Stormshire).
- **People and rivers picked as they are**, from its own lists.

| Share of names | Generated |
| -------------- | --------- |
| Two words      | 47%       |
| Possessive     | 17%       |
| -ton, -ham     | 5%        |

A gap the base cannot close is a question to the generator. Fords and fields were ten times too rare, and New, North and Old drowned among 300 rarer words, until the generator counted commonness squared, read low woodland as fields too, and let a ford stand on a large river.

### 8. Test what must not break

Test what a rule makes of a join, agreement, and forms that are drawn often. Do not test shares, exact sets of forms or forms drawn seldom: such tests fail by chance and on every change of weights.

## Rules to keep

- **Rendering is pure.** `Meanings` never draws from `Math.random`. A change that breaks this makes a meaning give another name each time, in the Name Editor and wherever a name is said anew.
- **Burgs, rivers, lakes, islands, generated states and provinces are named on a random sequence of their own** (`Toponyms.drawFor`), seeded by the map seed, the kind of place and its id, and a roll where they are regenerated. Naming one does not shift the draws of another or of the rest of the generation. So is what is made of a name later: `getAdjective` draws on a sequence of the noun's own, so a name always gives the same adjective, and a renamed burg moves no religion, population or border.
- **The same seed gives the same names**, and a scenario test checks it. Reordering the draws in `Toponyms` keeps that true but changes the names every existing seed gives.
- **Names do not repeat** among burgs, among states and among rivers.
- **A state takes only a land word its base has written.** A coined one would name a state like a town.
- **Loading a map never coins meanings.** An old map keeps its names as they are; its name bases and culture bases are converted once in `migrateLegacyNameBases`.
- **A base is loaded before anything is named in it.** Naming is synchronous and loads nothing: the bases the cultures use are loaded by the pipelines, on map load and where a culture takes another base. The Name Editor loads a base as it is selected; `regenerateMap` calls `NameBases.loadAll` before it erases the old map: a wait amid the generation would paint the map empty.
- **A shipped base the user left as it is saves by its id alone**, so it follows later data updates. Stored names do not change; new renderings do.

## Tests

| File                                                               | Covers                                                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `meanings.test.ts`                                                 | gloss, rendering in every base, forms, agreement, numerals, shortening                                      |
| `toponyms-generator.scenarios.test.ts`                             | a generated map: every burg has a meaning, no repeats, concepts fit their place, same seed gives same names |
| `names-generator.test.ts`                                          | base data: ids, rules that compile, the vocabulary written in English and Ruthenian, save and restore       |
| `notation.test.ts`, `sound-rules.test.ts`, `appropriation.test.ts` | the written form, the rules, foreign names                                                                  |

```bash
npx vitest run src/model/society/names
```
