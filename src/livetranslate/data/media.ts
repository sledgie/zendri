import type { Cue, LangCode, MediaItem, SubtitleTrack } from "../types";

type Line = [original: string, en: string, extra?: Record<string, string>];

const daysAgo = (d: number, hour = 19) => {
  const dt = new Date();
  dt.setDate(dt.getDate() - d);
  dt.setHours(hour, 10 + d * 7 % 50, 0, 0);
  return dt.toISOString();
};

/** Spreads subtitle lines evenly over the clip so cues stay in sync with the simulated timeline. */
function buildCues(prefix: string, lines: Line[], duration: number): Cue[] {
  const slot = duration / lines.length;
  return lines.map(([original, en, extra], i) => ({
    id: `${prefix}-${String(i + 1).padStart(2, "0")}`,
    start: Math.round((i * slot + 0.6) * 100) / 100,
    end: Math.round(((i + 1) * slot - 0.7) * 100) / 100,
    original,
    translations: { en, ...(extra ?? {}) },
  }));
}

function tracks(prefix: string, lang: LangCode, cueCount: number, extra: Partial<SubtitleTrack>[] = []): SubtitleTrack[] {
  const base: SubtitleTrack = {
    id: `${prefix}-embedded`,
    lang,
    kind: "embedded",
    label: `${lang.toUpperCase()} · embedded`,
    isDefault: true,
    cueCount,
  };
  return [base, ...extra.map((e, i) => ({ id: `${prefix}-x${i}`, lang: "en" as LangCode, kind: "external" as const, label: "", isDefault: false, cueCount, ...e }))];
}

const KYOTO_LINES: Line[] = [
  ["こんにちは。今日は日本の文化について話します。", "Hello. Today, we are going to talk about Japanese culture.", { fil: "Kumusta. Ngayon, pag-uusapan natin ang kultura ng Japan." }],
  ["京都の茶室へようこそ。朝の光がとても綺麗ですね。", "Welcome to a Kyoto tea room. The morning light is beautiful.", { fil: "Maligayang pagdating sa tearoom sa Kyoto. Ang ganda ng liwanag ng umaga." }],
  ["茶道は、ただお茶を飲むことではありません。", "The tea ceremony is not simply about drinking tea.", { fil: "Ang seremonya ng tsaa ay hindi basta pag-inom lang ng tsaa." }],
  ["まず、客人は静かに茶室へ入ります。", "First, the guests quietly enter the tea room.", { fil: "Una, tahimik na pumapasok ang mga bisita sa tearoom." }],
  ["抹茶は、先生が一つひとつ丁寧に点てます。", "The matcha is whisked carefully, one bowl at a time, by the master.", { fil: "Ang matcha ay maingat na hinahalo ng guro, isa-isang mangkok." }],
  ["器を回してから口をつけるのが作法です。", "The etiquette is to turn the bowl before drinking from it.", { fil: "Ang tamang asal ay paikutin muna ang mangkok bago uminom." }],
  ["この「一期一会」という言葉を知っていますか？", "Do you know the phrase \"ichigo ichie\"?", { fil: "Alam mo ba ang salitang \"ichigo ichie\"?" }],
  ["一度きりの出会いを大切にする、という意味です。", "It means treasuring each encounter, because it happens only once.", { fil: "Ibig sabihin, pahalagahan ang bawat pagkikita, dahil isang beses lang itong mangyayari." }],
  ["季節の和菓子も、とても大切な役割があります。", "Seasonal wagashi sweets also play a very important role.", { fil: "Ang mga wagashi na pang-season ay may mahalagang papel din." }],
  ["甘さと苦さの調和を楽しんでください。", "Please enjoy the balance between sweetness and bitterness.", { fil: "Pakiusap, tangkilikin ang balanse ng tamis at pait." }],
  ["庭の苔と石も、静けさを表しています。", "The moss and stones in the garden also express stillness.", { fil: "Ang lumot at mga bato sa hardin ay nagpapahayag din ng katahimikan." }],
  ["では、次の場面で実際のお点前をご覧ください。", "Now, let's see the actual preparation in the next scene.", { fil: "Ngayon, tingnan natin ang aktuwal na paghahanda sa susunod na eksena." }],
  ["次回は、着物の着付けについてお話しします。", "Next time, we'll talk about how to put on a kimono.", { fil: "Sa susunod, pag-uusapan natin kung paano magsuot ng kimono." }],
  ["ありがとうございました。", "Thank you for watching.", { fil: "Salamat sa panonood." }],
];

const SHINJUKU_LINES: Line[] = [
  ["夜の新宿は、まるで巨大な万華鏡のようです。", "At night, Shinjuku feels like a giant kaleidoscope."],
  ["駅を出ると、ネオンの光と音が一気に押し寄せます。", "When you leave the station, the neon lights and sounds rush at you all at once."],
  ["最初に寄るのは、焼き鳥の屋台です。", "Our first stop is a yakitori stall."],
  ["串はタレと塩のどちらにしますか？", "Would you like your skewers with tare sauce or salt?"],
  ["店主さんは、炭火の前で一本ずつ丁寧に焼いています。", "The owner grills each skewer carefully over charcoal."],
  ["次は、横丁の小さなラーメン店へ向かいましょう。", "Next, let's head to a small ramen shop in an alley."],
  ["食べ歩きは、この街の楽しみ方のひとつです。", "Eating while walking is one of the best ways to enjoy this city."],
];

const OSAKA_LINES: Line[] = [
  ["ここ道頓堀は、大阪の食い倒れの街として知られています。", "Dotonbori is famous as Osaka's city of eating until you drop."],
  ["川沿いの看板が、夜になると一斉に輝きます。", "The signs along the river light up all at once when night falls."],
  ["たこ焼きは、熱いうちに食べるのがおすすめです。", "It's best to eat takoyaki while it's still hot."],
  ["大阪の人は、とても気さくで話し好きなんですよ。", "People in Osaka are very friendly and love to talk."],
  ["橋の上から見る景色も、ぜひ楽しんでください。", "Please also enjoy the view from the bridge."],
  ["明日は、市場の朝ごはんを紹介しますね。", "Tomorrow, I'll show you a market breakfast."],
];

const SEOUL_LINES: Line[] = [
  ["안녕하세요, 오늘은 서울의 야시장을 함께 걸어볼게요.", "Hello, today we'll walk through a Seoul night market together.", { fil: "Kumusta, ngayon ay maglalakad tayo sa isang night market sa Seoul." }],
  ["이곳 광장시장은 백 년 넘게 사람들이 찾는 곳이에요.", "This Gwangjang Market has been loved by people for over a hundred years.", { fil: "Ang Gwangjang Market na ito ay minamahal ng mga tao sa mahigit isang daang taon." }],
  ["먼저 빈대떡부터 먹어볼까요?", "Shall we start with bindaetteok?", { fil: "Simulan natin sa bindaetteok?" }],
  ["바삭하고 고소해서 막걸리와 잘 어울려요.", "It's crispy and savory, and it goes perfectly with makgeolli.", { fil: "Malutong at masarap, at bagay na bagay sa makgeolli." }],
  ["이쪽의 떡볶이는 매콤하고 달콤한 맛이에요.", "This tteokbokki is spicy and sweet.", { fil: "Ang tteokbokki dito ay maanghang at matamis." }],
  ["여러분도 다음 주말에 꼭 한번 와보세요.", "Please come and visit next weekend.", { fil: "Pumunta rin kayo rito sa susunod na katapusan ng linggo." }],
];

const PARIS_LINES: Line[] = [
  ["Bonsoir, bienvenue sur les toits de Paris.", "Good evening, welcome to the rooftops of Paris."],
  ["La lumière du coucher de soleil transforme toute la ville.", "The sunset light transforms the entire city."],
  ["Ici, on voit la Butte Montmartre et la basilique du Sacré-Cœur.", "Here you can see Montmartre hill and the Sacré-Cœur basilica."],
  ["Les toits en zinc sont typiques de l'architecture haussmannienne.", "The zinc rooftops are typical of Haussmann-style architecture."],
  ["Prenons un moment pour respirer et admirer la vue.", "Let's take a moment to breathe and admire the view."],
  ["Merci de nous avoir suivis jusqu'ici.", "Thank you for following us up here."],
];

const SHANGHAI_LINES: Line[] = [
  ["大家好，今天我们来看看上海的现代建筑。", "Hello everyone, today we're looking at Shanghai's modern architecture."],
  ["这座塔楼的高度超过了六百米。", "The height of this tower exceeds six hundred meters."],
  ["它的外形设计灵感来自于传统的瓷器。", "Its design was inspired by traditional porcelain."],
  ["夜晚的灯光让整个陆家嘴看起来非常壮观。", "At night, the lights make the whole Lujiazui district look spectacular."],
  ["希望你们喜欢这次的上海之旅。", "I hope you enjoyed this trip to Shanghai."],
];

const CDMX_LINES: Line[] = [
  ["Buenos días, hoy visitamos el mercado de flores de la Ciudad de México.", "Good morning, today we're visiting the flower market of Mexico City."],
  ["Los cempasúchiles son muy importantes para el Día de Muertos.", "Marigolds are very important for Day of the Dead."],
  ["Cada puesto tiene colores increíbles y aromas muy intensos.", "Every stall has incredible colors and very intense aromas."],
  ["¿Quieres probar un poco de elote con chile y limón?", "Would you like to try some corn with chili and lime?"],
  ["¡Gracias por acompañarnos en este recorrido!", "Thanks for joining us on this tour!"],
];

const BERLIN_LINES: Line[] = [
  ["Willkommen in Berlin, heute erzählen wir die Geschichte der Mauer.", "Welcome to Berlin, today we tell the story of the Wall."],
  ["Hier stand die Grenze fast dreißig Jahre lang.", "The border stood here for almost thirty years."],
  ["Heute ist die Street Art an diesen Flächen ein wichtiges Zeichen der Freiheit.", "Today, street art on these surfaces is an important symbol of freedom."],
  ["Mit der Straßenbahn fahren wir nun weiter durch den Osten der Stadt.", "Now we ride the tram further through the east of the city."],
  ["Vielen Dank fürs Zuschauen, bis zum nächsten Mal!", "Thanks for watching, see you next time!"],
];

export const MEDIA: MediaItem[] = [
  {
    id: "v-kyoto-tea",
    title: "Kyoto Tea Ceremony — A Morning With the Masters",
    fileName: "KYOTO_TeaCeremony_4K_HEVC.mkv",
    folder: "/Family Videos/Travel/Japan 2025",
    channel: "KoiStream · Culture",
    sourceLang: "ja",
    durationSec: 168,
    sizeBytes: 1_420_000_000,
    resolution: "4K",
    uploadedAt: daysAgo(9),
    thumbnail: "https://images.pexels.com/photos/6249719/pexels-photo-6249719.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "https://videos.pexels.com/video-files/8507716/8507716-hd_1920_1080_25fps.mp4",
    description: "A quiet morning inside a Kyoto tea house, following a tea master through the full temae, from purifying the bowl to the final wagashi.",
    tags: ["culture", "tea", "kyoto", "documentary"],
    tracks: tracks("kyoto", "ja", 14, [{ kind: "translated", lang: "en", label: "EN · Live Translate", cueCount: 14 }, { kind: "external", lang: "fil", label: "FIL · uploaded (.srt)", cueCount: 14 }]),
    cues: buildCues("kyoto", KYOTO_LINES, 168),
  },
  {
    id: "v-shinjuku",
    title: "Shinjuku After Dark — Street Food Walk",
    fileName: "Shinjuku_NightWalk_2160p.mp4",
    folder: "/Family Videos/Travel/Tokyo",
    channel: "KoiStream · Food",
    sourceLang: "ja",
    durationSec: 318,
    sizeBytes: 2_140_000_000,
    resolution: "4K",
    uploadedAt: daysAgo(4),
    thumbnail: "https://images.pexels.com/photos/28535925/pexels-photo-28535925.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "https://videos.pexels.com/video-files/18624151/18624151-uhd_3840_2160_30fps.mp4",
    description: "A late-night stroll through the alleys of Shinjuku, sampling yakitori and ramen while the city lights up.",
    tags: ["food", "night", "tokyo"],
    tracks: tracks("shinjuku", "ja", 7, [{ kind: "translated", lang: "en", label: "EN · Live Translate", cueCount: 7 }]),
    cues: buildCues("shinjuku", SHINJUKU_LINES, 318),
  },
  {
    id: "v-osaka",
    title: "Osaka Dotonbori Night Walk",
    fileName: "Osaka_Dotonbori_Walk.mp4",
    folder: "/Family Videos/Travel/Japan 2025",
    channel: "SakuraStream · City",
    sourceLang: "ja",
    durationSec: 252,
    sizeBytes: 1_210_000_000,
    resolution: "4K",
    uploadedAt: daysAgo(14),
    thumbnail: "https://images.pexels.com/videos/31453316/building-busy-icon-japan-31453316.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=630&w=1200",
    clip: "https://videos.pexels.com/video-files/31453316/13412984_3840_2160_25fps.mp4",
    description: "Neon signs over the Dotonbori canal, takoyaki stalls and a friendly local guide explaining Osaka's food culture.",
    tags: ["osaka", "food", "city"],
    tracks: tracks("osaka", "ja", 6),
    cues: buildCues("osaka", OSAKA_LINES, 252),
  },
  {
    id: "v-seoul",
    title: "Seoul Night Market: Gwangjang Stalls",
    fileName: "Seoul_Gwangjang_Night.mov",
    folder: "/Family Videos/Travel/Korea",
    channel: "KoiStream · Food",
    sourceLang: "ko",
    durationSec: 204,
    sizeBytes: 1_610_000_000,
    resolution: "4K",
    uploadedAt: daysAgo(1),
    thumbnail: "https://images.pexels.com/photos/3871071/pexels-photo-3871071.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "https://videos.pexels.com/video-files/40352939/17241136_3840_2160_24fps.mp4",
    description: "A guided tour of the Gwangjang night stalls: bindaetteok, tteokbokki and makgeolli, with the vendors' own stories.",
    tags: ["korea", "market", "food"],
    tracks: tracks("seoul", "ko", 6, [{ kind: "translated", lang: "fil", label: "FIL · Live Translate", cueCount: 6 }]),
    cues: buildCues("seoul", SEOUL_LINES, 204),
  },
  {
    id: "v-paris",
    title: "Paris Rooftops at Golden Hour",
    fileName: "Paris_Rooftops_GoldenHour.mkv",
    folder: "/Family Videos/Documentaries",
    channel: "KoiStream · Travel",
    sourceLang: "fr",
    durationSec: 275,
    sizeBytes: 3_200_000_000,
    resolution: "4K",
    uploadedAt: daysAgo(6),
    thumbnail: "https://images.pexels.com/photos/14707452/pexels-photo-14707452.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "https://videos.pexels.com/video-files/40802983/17433646_3840_2160_25fps.mp4",
    description: "A calm documentary on the zinc roofs of Paris, from Montmartre to the Sacré-Cœur at sunset.",
    tags: ["paris", "documentary"],
    tracks: tracks("paris", "fr", 6),
    cues: buildCues("paris", PARIS_LINES, 275),
  },
  {
    id: "v-shanghai",
    title: "Shanghai: Towers and Old Streets",
    fileName: "Shanghai_Towers_Lujiazui.mp4",
    folder: "/Family Videos/Documentaries",
    channel: "SakuraStream · Architecture",
    sourceLang: "zh",
    durationSec: 236,
    sizeBytes: 2_400_000_000,
    resolution: "1080p",
    uploadedAt: daysAgo(21),
    thumbnail: "https://images.pexels.com/photos/16460876/pexels-photo-16460876.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "",
    description: "A short architecture walk through Lujiazui, comparing the glass towers with the lanes of the old city.",
    tags: ["architecture", "china"],
    tracks: tracks("shanghai", "zh", 5),
    cues: buildCues("shanghai", SHANGHAI_LINES, 236),
  },
  {
    id: "v-cdmx",
    title: "Mexico City Markets & Flower Stalls",
    fileName: "CDMX_Flower_Market.mp4",
    folder: "/Family Videos/Travel/Mexico",
    channel: "Home recording",
    sourceLang: "es",
    durationSec: 190,
    sizeBytes: 1_900_000_000,
    resolution: "1080p",
    uploadedAt: daysAgo(35),
    thumbnail: "https://images.pexels.com/photos/37813475/pexels-photo-37813475.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "",
    description: "Family recording from a Saturday at the flower market, with marigolds, elote and a lot of conversation.",
    tags: ["mexico", "market", "family"],
    tracks: tracks("cdmx", "es", 5, [{ kind: "external", lang: "en", label: "EN · uploaded (.vtt)", cueCount: 5 }]),
    cues: buildCues("cdmx", CDMX_LINES, 190),
  },
  {
    id: "v-berlin",
    title: "Berlin: Walls, Trams and Street Art",
    fileName: "Berlin_Walls_Tram_Art.mkv",
    folder: "/Family Videos/Documentaries",
    channel: "Home recording",
    sourceLang: "de",
    durationSec: 312,
    sizeBytes: 2_700_000_000,
    resolution: "1080p",
    uploadedAt: daysAgo(60),
    thumbnail: "https://images.pexels.com/photos/38894706/pexels-photo-38894706.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
    clip: "",
    description: "A tram ride through East Berlin with notes on the Wall, its remains and the murals that followed.",
    tags: ["berlin", "history"],
    tracks: tracks("berlin", "de", 5),
    cues: buildCues("berlin", BERLIN_LINES, 312),
  },
];

const MEDIA_BY_ID = Object.fromEntries(MEDIA.map((m) => [m.id, m])) as Record<string, MediaItem>;

export function getMedia(id: string | null | undefined): MediaItem | null {
  if (!id) return null;
  return MEDIA_BY_ID[id] ?? null;
}
