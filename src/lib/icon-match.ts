/**
 * Suggests category icons from a category's name ("Shopping" → shopping bag, cart, store), so the icon
 * picker can show the likely ones first. Pure and shared by the website and the app.
 *
 * Each icon lists words people use for it (stems, so "grocer" also matches "groceries"). The icon's own
 * name always counts too.
 */
const KEYWORDS: Record<string, string[]> = {
  train: ["train", "rail", "metro", "travel", "commute"],
  bus: ["bus", "commute", "transport", "travel", "ksrtc"],
  plane: ["plane", "flight", "air", "travel", "trip", "holiday", "vacation", "tour"],
  hotel: ["hotel", "stay", "lodge", "room", "travel", "trip", "resort"],
  utensils: ["food", "restaurant", "dining", "dine", "meal", "lunch", "dinner", "breakfast", "eat", "hotel", "mess", "canteen"],
  coffee: ["coffee", "tea", "chai", "cafe", "snack", "drink"],
  "shopping-cart": ["shopping", "shop", "grocer", "supermarket", "market", "kirana", "provision", "mart", "vegetable"],
  "shopping-bag": ["shopping", "shop", "purchase", "mall", "cloth", "fashion", "buy"],
  car: ["car", "vehicle", "drive", "parking", "service", "travel", "transport"],
  fuel: ["fuel", "petrol", "diesel", "gas", "cng", "vehicle"],
  bike: ["bike", "cycle", "bicycle", "scooter", "two wheeler"],
  home: ["home", "house", "rent", "household", "maintenance", "society"],
  zap: ["electric", "power", "current", "kseb", "bill", "utility", "energy"],
  wifi: ["wifi", "internet", "broadband", "data", "net"],
  smartphone: ["phone", "mobile", "recharge", "prepaid", "postpaid", "sim"],
  "heart-pulse": ["health", "medical", "fitness", "wellness", "hospital", "insurance"],
  pill: ["medicine", "medical", "pharmacy", "tablet", "drug", "health"],
  "graduation-cap": ["education", "school", "college", "fee", "tuition", "course", "study", "exam"],
  "book-open": ["book", "study", "read", "stationery", "library", "education", "magazine", "newspaper"],
  film: ["movie", "film", "cinema", "theatre", "netflix", "entertainment", "ott"],
  music: ["music", "spotify", "song", "concert", "entertainment"],
  gamepad: ["game", "gaming", "play", "entertainment", "toy"],
  gift: ["gift", "present", "birthday", "wedding", "donation", "festival"],
  shirt: ["cloth", "dress", "shirt", "fashion", "apparel", "tailor", "wear"],
  dumbbell: ["gym", "fitness", "workout", "exercise", "sport", "yoga"],
  "paw-print": ["pet", "animal", "vet"],
  baby: ["baby", "kid", "child", "diaper", "infant", "toy"],
  briefcase: ["work", "office", "business", "job", "salary", "professional"],
  receipt: ["bill", "receipt", "invoice", "expense", "tax", "misc"],
  "credit-card": ["card", "credit", "emi", "loan", "payment", "subscription"],
  wallet: ["wallet", "cash", "pocket", "allowance", "personal"],
  "piggy-bank": ["saving", "invest", "deposit", "chit", "fund", "emergency"],
  landmark: ["bank", "tax", "government", "loan", "emi", "insurance", "finance"],
  wrench: ["repair", "service", "maintenance", "tool", "plumber", "mechanic", "fix"],
  ticket: ["ticket", "event", "show", "booking", "entry"],
  globe: ["travel", "international", "online", "web", "abroad"],
  tag: ["other", "misc", "general", "tag", "sale"],
  sparkles: ["beauty", "salon", "spa", "cosmetic", "clean", "special"],
  calculator: ["account", "calculat", "tax", "budget"],
  sigma: ["total", "sum"],
  layers: ["group", "all", "combined"],
  apple: ["fruit", "food", "healthy", "grocer"],
  beer: ["beer", "bar", "alcohol", "liquor", "drink", "pub"],
  wine: ["wine", "alcohol", "liquor", "drink", "party"],
  pizza: ["pizza", "fast food", "junk", "takeaway", "swiggy", "zomato", "food"],
  sandwich: ["sandwich", "snack", "lunch", "bakery"],
  "ice-cream": ["ice cream", "dessert", "sweet"],
  soda: ["soda", "juice", "drink", "beverage", "cool drink"],
  croissant: ["bakery", "bread", "breakfast", "snack", "pastry"],
  fish: ["fish", "seafood", "meat", "market"],
  carrot: ["vegetable", "veg", "grocer", "farm"],
  ship: ["ship", "cruise", "ferry", "boat", "shipping", "courier"],
  taxi: ["taxi", "cab", "uber", "ola", "auto", "rickshaw", "commute"],
  truck: ["truck", "delivery", "transport", "shifting", "moving", "logistic", "courier", "freight"],
  "palm-tree": ["holiday", "vacation", "beach", "trip", "tour", "leisure"],
  umbrella: ["insurance", "rain", "monsoon", "cover", "protection"],
  camera: ["camera", "photo", "photography"],
  headphones: ["headphone", "audio", "music", "podcast", "gadget"],
  tv: ["tv", "television", "cable", "dth", "streaming", "subscription"],
  laptop: ["laptop", "computer", "software", "electronic", "gadget", "tech", "it"],
  watch: ["watch", "accessor", "jewel"],
  gem: ["gold", "jewel", "diamond", "ornament", "luxury"],
  scissors: ["salon", "haircut", "barber", "hair", "tailor", "grooming"],
  paintbrush: ["paint", "art", "craft", "decor", "renovat", "hobby"],
  lightbulb: ["electric", "light", "idea", "utility"],
  flame: ["gas", "lpg", "cylinder", "cooking", "fire"],
  leaf: ["garden", "plant", "organic", "green", "nature"],
  flower: ["flower", "garden", "pooja", "puja", "decor"],
  dog: ["dog", "pet", "puppy"],
  cat: ["cat", "pet", "kitten"],
  stethoscope: ["doctor", "clinic", "medical", "checkup", "consult", "health"],
  syringe: ["vaccin", "injection", "medical", "lab", "test"],
  school: ["school", "education", "fee", "tuition"],
  phone: ["phone", "call", "telephone", "landline", "recharge"],
  building: ["office", "rent", "building", "apartment", "flat", "society", "business"],
  hospital: ["hospital", "medical", "surgery", "health", "emergency"],
  "hand-coins": ["lend", "loan", "borrow", "debt", "interest", "income", "salary", "wage"],
  banknote: ["cash", "money", "salary", "income", "wage", "payment"],
  coins: ["coin", "change", "tip", "money", "income"],
  handshake: ["business", "deal", "partner", "client", "commission"],
  "hand-heart": ["charity", "donation", "help", "church", "temple", "mosque", "zakat", "offering"],
  party: ["party", "celebration", "festival", "event", "function"],
  cake: ["cake", "birthday", "bakery", "dessert", "sweet", "celebration"],
  trophy: ["sport", "prize", "competition", "award"],
  bed: ["bed", "furniture", "stay", "rent", "hostel", "pg"],
  sofa: ["furniture", "home", "interior", "decor"],
  bath: ["bath", "toiletr", "hygiene", "personal care", "soap"],
  laundry: ["laundry", "wash", "dry clean", "iron", "cloth"],
  package: ["package", "parcel", "courier", "delivery", "amazon", "flipkart", "online", "order"],
  store: ["store", "shop", "shopping", "retail", "supermarket", "kirana", "business", "stock"],
  footprints: ["walk", "shoe", "footwear", "trek", "hiking"],
  person: ["personal", "self", "me", "staff", "employee"],
  people: ["family", "people", "staff", "team", "friend", "salary", "wage"],
  "person-standing": ["personal", "self", "care"],
  contact: ["contact", "member", "membership", "client"],
  "heart-handshake": ["charity", "care", "support", "help", "family"],
  accessibility: ["care", "elder", "disab", "parent"],
  bird: ["bird", "pet"],
  rabbit: ["rabbit", "pet"],
  squirrel: ["squirrel", "animal"],
  turtle: ["turtle", "pet"],
  bone: ["pet food", "dog", "pet"],
  egg: ["egg", "poultry", "breakfast", "grocer"],
  milk: ["milk", "dairy", "curd", "ghee", "grocer"],
  bug: ["pest", "insect", "bug"],
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** How well one keyword fits the typed words: 3 exact, 2 a plural or longer form, 1 a word still being typed. */
function fit(kw: string, typed: string[], phrase: string): number {
  if (kw.includes(" ")) return phrase.includes(kw) ? 3 : 0;
  let best = 0;
  for (const w of typed) {
    if (w === kw) return 3;
    if (kw.length >= 3 && w.startsWith(kw)) best = Math.max(best, 2); // "groceries" ← "grocer"
    else if (w.length >= 3 && kw.startsWith(w)) best = Math.max(best, 1); // "shop" while typing "shopping"
  }
  return best;
}

/**
 * The icons that fit a category name, best first (at most `limit`). Empty when nothing fits.
 * Only names in `icons` are returned, in case the icon list and the keywords ever differ.
 */
export function suggestIcons(name: string, icons: readonly string[], limit = 8): string[] {
  const typed = words(name);
  if (!typed.length) return [];
  const phrase = typed.join(" ");
  const scored: { icon: string; score: number; i: number }[] = [];
  icons.forEach((icon, i) => {
    const kws = [...(KEYWORDS[icon] ?? []), ...words(icon)];
    let score = 0;
    for (const kw of kws) score += fit(kw, typed, phrase);
    if (score > 0) scored.push({ icon, score, i });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((s) => s.icon);
}
