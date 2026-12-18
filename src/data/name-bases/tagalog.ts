import type { WrittenNameBase } from "@/types/names";

// what stands at a place, a settlement or a land: a noun after it goes after the head, linked: Sapang Bato, Bayang Hari
const HEADS =
  "bahay|tahanan|bukid|sakahan|bulwagan|parang|kapatagan|palayan|lupa|gubat|kakahuyan|burol|gulod|bundok|tawiran|kuta|moog|tulay|daungan|pantalan|lambak|pamilihan|wawa|baybay|pulo|lawa|latian|putikan|bukal|damuhan|pampang|gilingan|tangos|bangin|bantayan|tagaytay|lagusan|balon|himpilan|minahan|hukay|tibagan|dambana|simbahan|ilog|sapa|batis|tubig|pahingahan|dulo|pintuan|tarangkahan|bakod|bato|agos|talon|halamanan|lungga|pugad|dapugan|luklukan|sungay|ulo|buhanginan|ilang|libis|tuktok|yungib|pandayan|punso|libingan|sangandaan|sanga|liko|liwasan|tuluyan|kamalig|bangan|kubo|puno|kahoy|daan|pilapil|bantay|awit|pag-asa|hagdan|puso|mata|sibat|kalasag|bayan|nayon|lungsod|pook|lupain|kaharian|kapuluan|baybayin";
// describing words and numerals: they lead, linked: Bagong Bayan, Mataas na Kahoy
const LEADS =
  "bago|luma|matanda|malaki|munti|maliit|mahaba|malapad|malalim|mataas|mababa|ilaya|itaas|ibaba|gitna|hilaga|timog|silangan|kanluran|itim|puti|pula|lunti|dilaw|ginto|abo|bughaw|madilim|maliwanag|maputla|malamig|mainit|tuyo|basa|tahimik|maganda|marikit|banal|malaya|malayo|bugtong|sunog|matamis|masaya|baluktot|masagana|mayaman|makitid|matarik|patag|bilog|mabilis|malinaw|sira|mapait|matigas|malakas|matalim|patay|tapat|mapalad|tigang|huli|mailap|tago|tulog|gala|dukha|pinagpala|lunod|dalawa|tatlo|apat|lima|pito|siyam|sampu|sandaan|sanlibo";

export const tagalog: WrittenNameBase = {
  description: "Places of the Tagalog lands of Luzon, in modern Filipino spelling",
  length: [4, 16],
  joining: ["na", "ng", "ni"], // stay lowercase between other words

  places: {
    names: [
      "Maynila",
      "Tondo",
      "Sampalok",
      "Pandakan",
      "Malate",
      "Binondo",
      "Kiyapo",
      "Bagumbayan",
      "Namayan",
      "Kalookan",
      "Malabon",
      "Nabotas",
      "Pasig",
      "Taguig",
      "Tagig",
      "Makati",
      "Mandaluyong",
      "Muntinlupa",
      "Palanyag",
      "Pasay",
      "Tambo",
      "Baklaran",
      "Dongalo",
      "Longos",
      "Tugatog",
      "Hulong Duhat",
      "Niyugan",
      "Bagbagin",
      "Malinta",
      "Dalandanan",
      "Lawang Bato",
      "Bignay",
      "Ugong",
      "Mapulang Lupa",
      "Wawang Pulo",
      "Kapasigan",
      "Bagong Ilog",
      "Bambang",
      "Kaniyugan",
      "Kalawaan",
      "Malinaw",
      "Manggahan",
      "Maybunga",
      "Palatiw",
      "Pinagbuhatan",
      "Santolan",
      "Napindan",
      "Tipas",
      "Tuktukan",
      "Wawa",
      "Bangkal",
      "Hulo",
      "Hagdang Bato",
      "Daang Bakal",
      "Malamig",
      "Pag-asa",
      "Bagong Silangan",
      "Bagong Silang",
      "Bagong Pag-asa",
      "Balong Bato",
      "Batasan",
      "Kamuning",
      "Libis",
      "Matandang Balara",
      "Pansol",
      "Kaingin",
      "Malaya",
      "Mangga",
      "Sangandaan",
      "Bagbag",
      "Antipolo",
      "Angono",
      "Baras",
      "Binangonan",
      "Kainta",
      "Halahala",
      "Morong",
      "Tanay",
      "Taytay",
      "Kalawis",
      "Pantok",
      "Mambog",
      "Bumbong",
      "Dalig",
      "Mayamot",
      "Munting Dilaw",
      "Bagong Nayon",
      "Bulakan",
      "Malolos",
      "Baliwag",
      "Hagonoy",
      "Pulilan",
      "Kalumpit",
      "Paombong",
      "Giginto",
      "Bokawe",
      "Marilaw",
      "Meykawayan",
      "Pandi",
      "Angat",
      "Kingwa",
      "Bigaa",
      "Atlag",
      "Babatnin",
      "Balite",
      "Bulihan",
      "Katmon",
      "Dakila",
      "Ginhawa",
      "Ligas",
      "Mabolo",
      "Tabe",
      "Iba",
      "Pugad",
      "Hinukay",
      "Matang Tubig",
      "Sabang",
      "Tangos",
      "Tibag",
      "Lumbak",
      "Tabon",
      "Taal",
      "Bulusan",
      "Kalumpang",
      "Sapang Bayan",
      "Sulipan",
      "Patubig",
      "Tabing Ilog",
      "Ibayo",
      "Batia",
      "Bundukan",
      "Bunlo",
      "Duhat",
      "Wakas",
      "Pulong Gubat",
      "Banga",
      "Kamalig",
      "Langka",
      "Lawa",
      "Pandayan",
      "Baybay",
      "Pulong Yantok",
      "Sapang Palay",
      "Tungkong Mangga",
      "Pulong Buhangin",
      "Binakod",
      "Tawiran",
      "Maysantol",
      "Tibig",
      "Kawit",
      "Imus",
      "Bakoor",
      "Indang",
      "Silang",
      "Naik",
      "Maragondon",
      "Tagaytay",
      "Kabite",
      "Bayan Luma",
      "Pasong Buwaya",
      "Niyog",
      "Talaba",
      "Dulong Bayan",
      "Tabing Dagat",
      "Digman",
      "Biga",
      "Kaong",
      "Munting Ilog",
      "Pook",
      "Puting Kahoy",
      "Tubuan",
      "Pasong Langka",
      "Batas",
      "Batong Dalig",
      "Banaba",
      "Bankod",
      "Mataas na Lupa",
      "Balsahan",
      "Bukana",
      "Halang",
      "Labak",
      "Bukal",
      "Mabato",
      "Tulay",
      "Kaybagal",
      "Sungay",
      "Dapdap",
      "Sambong",
      "Bai",
      "Binyan",
      "Kabuyaw",
      "Kalamba",
      "Kalawan",
      "Kabinti",
      "Liliw",
      "Lumban",
      "Mabitak",
      "Mahayhay",
      "Paete",
      "Pagsanhan",
      "Pakil",
      "Pangil",
      "Pila",
      "Siniloan",
      "Batong Malake",
      "Maahas",
      "Timugan",
      "Burol",
      "Makiling",
      "Masili",
      "Parian",
      "Puting Lupa",
      "Sirang Lupa",
      "Tulo",
      "Ulango",
      "Bubuyan",
      "Banay-banay",
      "Butong",
      "Gulod",
      "Mamatid",
      "Pulo",
      "Sala",
      "Soro-soro",
      "Tubigan",
      "Lipa",
      "Batangas",
      "Balayan",
      "Nasugbu",
      "Tanawan",
      "Kalatagan",
      "Lian",
      "Tuy",
      "Kalaka",
      "Bauan",
      "Ibaan",
      "Taysan",
      "Alitagtag",
      "Tingloy",
      "Balete",
      "Mataasnakahoy",
      "Talisay",
      "Bagong Pook",
      "Banaybanay",
      "Bugtong na Pulo",
      "Bulaklakan",
      "Dagatan",
      "Duhatan",
      "Kayumanggi",
      "Latag",
      "Lumbang",
      "Munting Pulo",
      "Sampaga",
      "Alangilan",
      "Kumintang",
      "Kuta",
      "Mahabang Dahilig",
      "Mahabang Parang",
      "Talahib",
      "Tingga",
      "Ambulong",
      "Bilog-bilog",
      "Malaking Pulo",
      "Pantay Matanda",
      "Sambat",
      "Santol",
      "Talaga",
      "Balisong",
      "Kambingan",
      "Ilog",
      "Ipil",
      "Mahabang Lodlod",
      "Dilaw",
      "Lagnas",
      "Lukban",
      "Malalay",
      "Munting Tubig",
      "Taktak",
      "Banilad",
      "Kugunan",
      "Lumbangan",
      "Malapad na Bato",
      "Mataas na Pulo",
      "Pantalan",
      "Tayabas",
      "Mauban",
      "Sariaya",
      "Tiaong",
      "Pagbilaw",
      "Atimonan",
      "Gumaka",
      "Kalawag",
      "Unisan",
      "Makalelon",
      "Mulanay",
      "Katanawan",
      "Ginayangan",
      "Tagkawayan",
      "Agdangan",
      "Dingalan",
      "Baler",
      "Kasiguran",
      "Dipakulaw",
      "Ibabang Dupay",
      "Ilayang Dupay",
      "Ibabang Iyam",
      "Ilayang Iyam",
      "Ibabang Talim",
      "Ilayang Talim",
      "Boak",
      "Gasan",
      "Mogpog",
      "Kalapan",
      "Pinamalayan",
      "Bongabong",
      "Bansud",
      "Mansalay",
      "Bulalakaw",
      "Pola",
      "Mamburaw",
      "Sablayan",
      "Paluan",
      "Lubang",
      "Abukay",
      "Bagak",
      "Balanga",
      "Dinalupihan",
      "Limay",
      "Orani",
      "Samal",
      "Kabanatuan",
      "Gapan",
      "Palayan"
    ]
  },

  waters: {
    mode: "pick",
    names: [
      "Pasig",
      "Angat",
      "Pampanga",
      "Pansipit",
      "Pagsanhan",
      "Kaliraya",
      "Lumot",
      "Bunot",
      "Palakpakin",
      "Pandin",
      "Yambo",
      "Kalibato",
      "Mohikap",
      "Tikub",
      "Sampalok",
      "Taal",
      "Bai",
      "Tullahan",
      "Napindan",
      "Malabon",
      "Marilaw",
      "Bokawe",
      "Pantabangan",
      "Umiray",
      "Agos",
      "Kanan",
      "Iyam",
      "Lagnas",
      "Kawayan",
      "Tibig",
      "Maragondon",
      "Kanas",
      "Imus",
      "Bakoor",
      "Talisay",
      "Kalumpang",
      "Labak",
      "Dalig",
      "Tanay",
      "Morong",
      "Hagonoy",
      "Balanga",
      "Sapang Bato",
      "Bukal",
      "Malaking Ilog",
      "Munting Ilog"
    ]
  },

  people: {
    male: {
      mode: "pick",
      names: [
        "Lakandula",
        "Sulayman",
        "Ache",
        "Lakantagkan",
        "Kalamayin",
        "Salalila",
        "Gatmaitan",
        "Gatdula",
        "Gatbonton",
        "Gatpandan",
        "Gatlontok",
        "Gatsalian",
        "Dimasalang",
        "Dimagiba",
        "Dimakulangan",
        "Dimayuga",
        "Dimaano",
        "Dimalanta",
        "Dimatulak",
        "Dimalibot",
        "Dimaandal",
        "Dimapilis",
        "Makaraeg",
        "Makapagal",
        "Makalintal",
        "Makaraig",
        "Makaspak",
        "Mangubat",
        "Manalo",
        "Manalastas",
        "Manansala",
        "Mangahas",
        "Mangalindan",
        "Magtanggol",
        "Maglaya",
        "Magat",
        "Malakas",
        "Makisig",
        "Magiting",
        "Matapang",
        "Bayani",
        "Dakila",
        "Lakan",
        "Kidlat",
        "Kulog",
        "Bagwis",
        "Banaag",
        "Sinag",
        "Agos",
        "Panday",
        "Dalisay",
        "Tagumpay"
      ]
    },
    female: {
      mode: "pick",
      names: [
        "Kalangitan",
        "Dayang",
        "Lakambini",
        "Ligaya",
        "Dalisay",
        "Mayumi",
        "Tala",
        "Amihan",
        "Luningning",
        "Malaya",
        "Liwayway",
        "Hiraya",
        "Maganda",
        "Marilag",
        "Marikit",
        "Diwa",
        "Bituin",
        "Mutya",
        "Hiyas",
        "Lualhati",
        "Liwanag",
        "Ningning",
        "Kislap",
        "Sinta",
        "Liyag",
        "Irog",
        "Dangal",
        "Paraluman",
        "Ilaw",
        "Sampaga",
        "Ganda",
        "Mahal",
        "Tanglaw",
        "Bulaklak",
        "Hamog",
        "Ulan",
        "Bahaghari"
      ]
    }
  },

  rules: [
    // a place word or a person is no "place of": Bayang Hari, not Mayhari
    {
      match: `^may?\\+(?=(?:mang[a-z]+|dalaga|dayang|hari|lakan|datu|katalonan|panday|bathala|anito|matanda)$|(?:${HEADS})$(?<=(?:an|in)))`,
      replace: "bayang ",
      at: "join"
    },
    String.raw`
^(ma|may|ka)\+ => $1 | join
o([^aeiou+ ]*)\+(an|in)$ => u$1+$2 | join
(?<=[aeiou])\+(an|in)$ => h$1 | join
\+(an|in)$ => $1 | join`,
    { match: `^(?!(?:${LEADS})\\+)([a-z-]+)\\+(${HEADS})$`, replace: "$2+$1", at: "join" },
    // the linker: -ng after a vowel or for a final n, na after another consonant
    { match: "([aeiou])\\+", replace: "$1ng ", at: "join" },
    { match: "n\\+", replace: "ng ", at: "join" },
    { match: "\\+", replace: " na ", at: "join" },
    { match: "^(?:bayan|nayon|pook) n[gi] ", replace: "", at: "join" }, // a town of a river or a founder is called by it
    { match: "^bagong (?=b)", replace: "bagum", chance: 0.3 }, // Bagumbayan
    { match: "^lumang (?=bayan$)", replace: "lumang", chance: 0.3 } // Lumangbayan
  ],

  // what stands at a place leads and what describes it follows, linked by -ng or na: Sapang Palay, Pulong Buhangin; a
  // describing word leads: Bagong Bayan; a place of something takes -an or ma-, may-: Bulakan, Mabato, Maynila
  grammar: "stem: ^(?![a-z-]*(?:an|in)$) =>",
  lexicon: `
# settlements
city: ^an 7, may+ 2, bayan 2
town: ^an 8, may+ 3, ma+ 3, bayan 1
village: ^an 7, ^in 1, may+ 3, ma+ 3, nayon 1
hamlet: ^an 5, ^in 1, ma+ 3, nayon 1, pook 1

# places
home: bahay 4, tahanan 2
farm: bukid 5, sakahan 2
hall: bulwagan 3
field: parang 5, bukid 3, palayan 3, kapatagan 2, lupa 2
wood: gubat 7, kakahuyan 1
hill: burol 6, gulod 6, bundok 1
ford: tawiran 6
fort: kuta 7, moog 2
bridge: tulay 8
harbour: daungan 5, pantalan 4
valley: lambak 6
market: pamilihan 5
castle: kuta 4, moog 3
mouth: wawa 9
mount: bundok 9
shore: baybay 5, baybayin 2
island: pulo 9
lake: lawa 9
haven: daungan 4, pantalan 2
marsh: latian 5, putikan 3
spring: bukal 8
meadow: parang 4, damuhan 4
grove: kakahuyan 2
bank: pampang 6
mill: gilingan 5
cape: tangos 6
cliff: bangin 6
tower: bantayan 4
ridge: gulod 5, tagaytay 4
pass: lagusan 4
heath: parang 3
pool: lawa 4
well: balon 7
camp: himpilan 3
mine: minahan 3, hukay 2
quarry: tibagan 5
temple: dambana 5
abbey: simbahan 4
river: ilog 9
brook: sapa 8, batis 4
water: tubig 7
keep: kuta 4
hold: kuta 3, moog 2
watch: bantayan 5
rest: pahingahan 3
end: dulo 6
landing: daungan 4, pantalan 3
gate: pintuan 3, tarangkahan 3
wall: bakod 3, kuta 2
rock: bato 9
crag: bato 3, bangin 2
fell: bundok 4
run: sapa 4, agos 2
falls: talon 7
garden: halamanan 5
hedge: bakod 4
den: lungga 4
nest: pugad 6
roost: pugad 2
hearth: dapugan 3
seat: luklukan 2
horn: sungay 4
head: ulo 4
point: tangos 4, dulo 2
sands: buhanginan 6
dune: buhanginan 3
waste: ilang 3
fen: latian 4
glade: parang 3
glen: lambak 3
hollow: libis 4
gorge: bangin 4
peak: tuktok 7
spire: tuktok 2
cave: yungib 6
forge: pandayan 6
barrow: punso 4
grave: libingan 4
shrine: dambana 6
crossing: tawiran 6
ferry: tawiran 4
fork: sangandaan 4, sanga 3
bend: liko 4
square: liwasan 4
inn: tuluyan 3, pahingahan 2
barn: kamalig 6, bangan 2
pasture: damuhan 4
lodge: kubo 5
tarn: lawa 4
tree: puno 4, kahoy 4
way: daan 6
dike: pilapil 5
guard: bantay 4
song: awit 2
stair: hagdan 3

# modifiers
new: bago+ 10
old: luma+ 8, matanda+ 3
great: malaki+ 9
little: munti+ 8, maliit+ 3
long: mahaba+ 7, mahaba*x 2
broad: malapad+ 6, malapad*x 2
deep: malalim+ 6, malalim*x 2
high: mataas+ 8, mataas*x 2
low: mababa+ 6
upper: ilaya+ 7, itaas+ 3
lower: ibaba+ 8
middle: gitna+ 6
north: hilaga+ 6
south: timog+ 6
east: silangan+ 6
west: kanluran+ 6
black: itim+ 6
white: puti+ 8
red: pula+ 8
green: lunti+ 5
golden: ginto+ 5
grey: abo+ 3
blue: bughaw+ 4
dark: madilim+ 4, madilim*x 2
bright: maliwanag+ 4, maliwanag*x 2
yellow: dilaw+ 5
pale: maputla+ 3
crimson: pula+ 2
cold: malamig+ 5, malamig*x 2
warm: mainit+ 4, mainit*x 2
dry: tuyo+ 4
wet: basa+ 3
quiet: tahimik+ 4
fair: maganda+ 5, marikit+ 2, maganda*x 2
holy: banal+ 5
free: malaya+ 5, malaya*x 2
far: malayo+ 4, malayo*x 2
lone: bugtong+ 5
burnt: sunog+ 4
sweet: matamis+ 4, matamis*x 2
merry: masaya+ 3, masaya*x 2
crooked: baluktot+ 3
rich: masagana+ 4, mayaman+ 2, masagana*x 2
narrow: makitid+ 4, makitid*x 2
steep: matarik+ 4, matarik*x 2
flat: patag+ 4
round: bilog+ 4
swift: mabilis+ 4, mabilis*x 2
clear: malinaw+ 5, malinaw*x 2
broken: sira+ 4
bitter: mapait+ 3, mapait*x 2
hard: matigas+ 3, matigas*x 2
strong: malakas+ 4, malakas*x 2
sharp: matalim+ 3, matalim*x 2
dead: patay+ 2
true: tapat+ 2
lucky: mapalad+ 3, mapalad*x 2
barren: tigang+ 3
last: huli+ 2
wild: mailap+ 3
hidden: tago+ 3
sleeping: tulog+ 2
wandering: gala+ 2
poor: dukha+ 2
blessed: pinagpala+ 2
drowned: lunod+ 2
stone: bato 9
iron: bakal 5
copper: tanso 4
silver: pilak 5
gold: ginto 6
salt: asin 6
sand: buhangin 6
clay: luwad 4
chalk: apog 4
mud: putik 5
coal: uling 4
moss: lumot 4
wind: hangin 5, amihan 3, habagat 2
mist: ulap 4
storm: bagyo 4
thunder: kulog 3, kidlat 2
cloud: ulap 3
rain: ulan 4
sun: araw 5
moon: buwan 5
star: bituin 4, tala 3
shadow: anino 3
fire: apoy 4
honey: pulot 4
wine: alak 3
wheat: palay 7
hay: dayami 3
king: hari 7, lakan 3
lord: datu 5
lady: dayang 5
maiden: dalaga 4
elder: matanda 3
priest: katalonan 3
smith: panday 5
fisher: mangingisda 3
hunter: mangangaso 3
merchant: mangangalakal 2
god: bathala 3, anito 3
oak: molawin 4
ash: ipil 5
elm: balete 6
willow: talisay 6
birch: kawayan 7
thorn: tinik 4
reed: tambo 6, talahib 4, kugon 3
heather: kugon 3
rose: sampaga 3
flower: bulaklak 5
apple: mangga 6
pear: santol 5
cherry: duhat 5
linden: lumbang 5
beech: bangkal 5
maple: katmon 3
hazel: niyog 6, pili 2
cedar: kalantas 3
berry: bignay 4
grass: damo 4
leaf: dahon 3
mushroom: kabute 2
eagle: banoy 4, haribon 2
hawk: lawin 6
deer: usa 5
ox: kalabaw 6
sheep: tupa 3
goat: kambing 5
boar: baboy 5
raven: uwak 4
crow: uwak 5
heron: tagak 5
crane: tagak 3
duck: itik 4
dove: kalapati 4
owl: kuwago 3
fish: isda 5
hound: aso 4
bee: bubuyog 3
serpent: ahas 5, sawa 2
dragon: bakunawa 3
horse: kabayo 3
gull: kanaway 2
pike: dalag 3
eel: igat 2
crab: talangka 3
toad: palaka 3
lizard: butiki 2
spider: gagamba 2
cat: pusa 2
rat: daga 2
bat: paniki 3
rooster: tandang 3
nettle: lipa 4
pea: patani 2
milk: gatas 2
glass: salamin 2
flint: pingkian 2
night: gabi 3
dusk: takipsilim 2
dawn: liwayway 3
sky: langit 4
ember: baga 2
smoke: usok 2
blood: dugo 2
bone: buto 2
dust: alikabok 2
pearl: mutya 3
winter: taglamig 2
widow: balo 2
witch: mangkukulam 2
thief: magnanakaw 2
robber: tulisan 3
sailor: mandaragat 2
warrior: mandirigma 3
orphan: ulila 2
friend: kaibigan 2
miller: manggigiling 2
sword: tabak 3
axe: palakol 2
arrow: palaso 3
boat: bangka 4
sail: layag 2
ring: singsing 2
feast: piging 2
treasure: kayamanan 2
feather: balahibo 2
wing: pakpak 2
skull: bungo 2
wheel: gulong 2
peace: kapayapaan 2
glory: luwalhati 2
victory: tagumpay 3

# numerals
two: dalawa+ 4
three: tatlo+ 5
four: apat+ 3
five: lima+ 4
seven: pito+ 5
nine: siyam+ 2
ten: sampu+ 2
hundred: sandaan+ 2
thousand: sanlibo+ 2

# lands
land: lupain 6, lupa 2
realm: kaharian 5
country: lupain 3
coast: baybayin 4
isles: kapuluan 5
`,
  settled: 0.85,
  patterns: {
    feature: { weight: 24, templates: "{generic} 4, ka{generic}an" },
    "modifier-generic": { weight: 44, templates: "{modifier}{generic} 6, {generic}{modifier} 4, {modifier} 3" },
    "owner-generic": { weight: 8, female: 0.25, templates: "{root} 8, {generic} ni {root}" },
    "generic-of": { weight: 12, templates: "{root} 4, {root}an 2, {generic} ng {root} 2" },
    compound: { weight: 2, templates: "{modifier}{generic} 4, {generic}{modifier} 4" },
    relative: { weight: 6, templates: "{modifier}{root}" },
    "root-land": { templates: "ka{root}an 4, {generic} ng {root} 3" },
    "modifier-land": { templates: "{modifier}{generic}" }
  }
};
