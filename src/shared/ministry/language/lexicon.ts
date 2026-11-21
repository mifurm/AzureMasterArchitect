import type { TrainedLanguage } from "./training-text.js";

/**
 * Closed-class words (pronouns, conjunctions, auxiliaries, question words) that are frequent in everyday and
 * emergency speech. Each language contributes its own list; the identifier weights every word by how often it
 * occurs in each language's training snippets, so words shared between languages ("on", "in", "ja") carry
 * little evidence and words unique to one language carry a lot.
 */
export const functionWords: Record<TrainedLanguage, readonly string[]> = {
  fi: [
    "ja", "on", "ei", "en", "et", "emme", "ette", "eivät", "ole", "olen", "olet", "olemme", "olette", "ovat",
    "oli", "olivat", "että", "mutta", "kun", "tai", "jos", "vain", "myös", "niin", "kuin", "hän", "he", "me",
    "te", "minä", "sinä", "mä", "sä", "se", "ne", "minun", "sinun", "mun", "sun", "hänen", "meidän", "heidän",
    "tämä", "tuo", "nämä", "tässä", "siellä", "täällä", "nyt", "kyllä", "voi", "voin", "voit", "voitte",
    "pitää", "tulee", "mikä", "missä", "kuka", "mitä", "miten", "kuinka", "miksi", "milloin", "kanssa",
    "ilman", "jo", "vielä", "hyvin", "kiitos", "anteeksi", "hei", "apua", "minulla", "sinulla", "hänellä",
    "meillä", "heillä", "mulla", "sulla", "mua", "itse", "kaikki", "joka", "koska", "vaikka", "ennen",
    "jälkeen", "luona", "kautta", "olkaa", "älä", "älkää", "sitten", "sen", "sitä", "tätä", "tämän"
  ],
  sv: [
    "och", "att", "det", "den", "de", "en", "ett", "är", "var", "har", "hade", "inte", "jag", "du", "han",
    "hon", "vi", "ni", "min", "mitt", "mina", "din", "ditt", "hans", "hennes", "vår", "er", "som", "på", "i",
    "av", "för", "med", "till", "från", "om", "men", "eller", "så", "när", "där", "här", "vad", "vem", "hur",
    "varför", "kan", "ska", "vill", "måste", "får", "blir", "mycket", "bara", "också", "alla", "ingen",
    "något", "någon", "nu", "sedan", "innan", "efter", "hos", "under", "över", "vid", "utan", "ja", "nej",
    "tack", "hej", "hjälp", "snälla", "mig", "dig", "honom", "henne", "oss", "dem", "sig", "sin", "sitt", "sina"
  ],
  en: [
    "the", "a", "an", "and", "or", "but", "is", "are", "was", "were", "be", "been", "am", "i", "you", "he",
    "she", "it", "we", "they", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those",
    "here", "there", "not", "no", "yes", "do", "does", "did", "have", "has", "had", "can", "could", "will",
    "would", "should", "please", "help", "what", "where", "who", "when", "how", "why", "in", "on", "at", "to",
    "of", "for", "with", "from", "by", "as", "if", "so", "very", "just", "now", "then", "too", "also", "still",
    "again", "don't", "i'm", "it's", "he's", "she's", "isn't", "hasn't", "me", "him", "us", "them", "its",
    "some", "any", "all"
  ],
  sme: [
    "ja", "lea", "leat", "lean", "leaba", "ii", "in", "it", "eat", "eai", "ean", "ale", "mun", "don", "son",
    "moai", "doai", "soai", "mii", "dii", "sii", "mu", "du", "su", "min", "din", "sin", "mus", "dus", "sus",
    "mis", "munnje", "dutnje", "sutnje", "dat", "dát", "dan", "dán", "daid", "dáid", "ahte", "go", "vai",
    "muhto", "dahje", "maid", "gii", "gos", "mo", "man", "goas", "manne", "makkár", "dál", "dáppe", "doppe",
    "ovdal", "maŋŋel", "vel", "ain", "juo", "dušše", "maiddái", "nu", "hui", "bures", "buorre", "olu", "buot",
    "sáhtán", "sáhtát", "sáhttá", "galgat", "galggan", "dárbbašan", "dárbbašat", "boahtá", "dieđán", "orru",
    "dalle", "dasto", "dannego", "jus"
  ],
  ru: [
    "и", "в", "во", "не", "на", "я", "ты", "он", "она", "оно", "мы", "вы", "они", "мой", "моя", "моё", "мои",
    "его", "её", "их", "наш", "ваш", "это", "этот", "эта", "эти", "тот", "что", "как", "где", "когда",
    "почему", "зачем", "кто", "какой", "который", "но", "а", "или", "если", "то", "же", "ли", "бы", "только",
    "уже", "ещё", "очень", "тут", "здесь", "там", "сейчас", "сегодня", "да", "нет", "пожалуйста", "спасибо",
    "мне", "меня", "тебе", "ему", "ей", "нам", "вам", "им", "у", "с", "со", "к", "по", "о", "об", "от", "до",
    "за", "из", "для", "при", "без", "под", "над", "через", "был", "была", "было", "были", "есть", "нужно",
    "надо", "можно", "нельзя"
  ],
  uk: [
    "і", "й", "та", "в", "у", "не", "на", "я", "ти", "він", "вона", "воно", "ми", "ви", "вони", "мій", "моя",
    "моє", "мої", "його", "її", "їх", "наш", "ваш", "це", "цей", "ця", "ці", "той", "що", "як", "де", "коли",
    "чому", "навіщо", "хто", "який", "котрий", "але", "а", "або", "чи", "якщо", "то", "же", "тільки", "вже",
    "ще", "дуже", "тут", "там", "зараз", "сьогодні", "так", "ні", "будь", "ласка", "дякую", "мені", "мене",
    "тобі", "йому", "їй", "нам", "вам", "їм", "з", "із", "до", "по", "про", "від", "за", "для", "при", "без",
    "під", "над", "через", "був", "була", "було", "були", "є", "потрібно", "треба", "можна"
  ]
};

/**
 * Letters of each script that none of the supported languages uses, as evidence that the text is in some other
 * language written in the same script (Persian, Serbian, Turkish, ...). Arabic-script letters that Arabic
 * dialect writing or loan-word spelling also uses (پ چ ڤ گ ژ) are deliberately excluded.
 */
export const foreignLetters = {
  latin: "ßñçğşıøæõłąęćńśźżőűăîâșțěřůýãêèìòùœïëôûíóúà",
  cyrillic: "ўђјљњћџѓќѕәғқңөұүһӣӯҳҷӏѝѐ",
  arabic: "کیہھےٹڈڑںټډړږښګڼۍڕڵۆێەۊۋۀۃۓېۇۈ"
} as const;
