// English / Tamil labels for the two field forms (sign-up and log help). Saved values stay in English.
export type Lang = "en" | "ta";
export const LANG_COOKIE = "ri_lang";

const en = {
  newTitle: "Sign up a rural entrepreneur",
  newPickChapter: "Pick their chapter.",
  newBelongs: (c: string) => `They will belong to the ${c} chapter.`,
  newTime: "Takes about two minutes.",
  chapter: "Chapter *", pickChapter: "Pick a chapter",
  aboutPerson: "About the person", fullName: "Full name *", mobile: "Mobile number *", digits: "10 digits",
  sameWhatsapp: "WhatsApp is on the same number", whatsapp: "WhatsApp number", email: "Email (if any)",
  photoPerson: "Photo of the entrepreneur",
  aboutBusiness: "About the business", businessName: "Business name", businessType: "Type of business *", pickOne: "Pick one",
  village: "Village / town", district: "District",
  income: "Income per month today (₹)", incomeHint: "This is the starting point. Growth is measured from here.", eg4000: "e.g. 4000",
  logo: "Business logo (if any)",
  consentLead: "Consent (read this to them):",
  consentText: "“Yi will keep your name, photo, phone and business details to support your business. Your own chapter and the national Yi RI team can see them. Other chapters and public displays show only totals, never your name with your income.”",
  consentYes: "They said yes.",
  save: "Save and get their Yi RI ID", saving: "Saving…",
  logTitle: (n: string) => `Log help for ${n}`, logSteps: "three quick steps",
  kind: "1. What kind of help? *", what: "2. What was done? (one line) *", whatEg: "e.g. Attended packaging session at chapter meet",
  when: "3. When *", people: "People there", optional: "optional",
  more: "More (photo, note, stage)", photo: "Photo", note: "Note", noteEg: "What changed for them? What is next?",
  moveStage: "Move to stage", keepAs: (s: string) => `Keep as is (${s})`, saveHelp: "Save help",
  biz: {} as Record<string, string>, kinds: {} as Record<string, string>, stages: {} as Record<string, string>,
};
export type Dict = typeof en;

const ta: Dict = {
  newTitle: "கிராமப்புற தொழில்முனைவோரைப் பதிவு செய்யுங்கள்",
  newPickChapter: "அவரது சேப்டரைத் தேர்ந்தெடுங்கள்.",
  newBelongs: (c: string) => `அவர் ${c} சேப்டரைச் சேர்ந்தவராக இருப்பார்.`,
  newTime: "சுமார் இரண்டு நிமிடங்கள் ஆகும்.",
  chapter: "சேப்டர் *", pickChapter: "சேப்டரைத் தேர்ந்தெடுங்கள்",
  aboutPerson: "நபரைப் பற்றி", fullName: "முழுப் பெயர் *", mobile: "கைபேசி எண் *", digits: "10 இலக்கங்கள்",
  sameWhatsapp: "வாட்ஸ்அப் இதே எண்ணில் உள்ளது", whatsapp: "வாட்ஸ்அப் எண்", email: "மின்னஞ்சல் (இருந்தால்)",
  photoPerson: "தொழில்முனைவோரின் புகைப்படம்",
  aboutBusiness: "தொழிலைப் பற்றி", businessName: "தொழிலின் பெயர்", businessType: "தொழிலின் வகை *", pickOne: "ஒன்றைத் தேர்ந்தெடுங்கள்",
  village: "கிராமம் / ஊர்", district: "மாவட்டம்",
  income: "இன்றைய மாத வருமானம் (₹)", incomeHint: "இதுவே தொடக்கப் புள்ளி. வளர்ச்சி இங்கிருந்து கணக்கிடப்படும்.", eg4000: "எ.கா. 4000",
  logo: "தொழில் லோகோ (இருந்தால்)",
  consentLead: "ஒப்புதல் (இதை அவருக்குப் படித்துக் காட்டுங்கள்):",
  consentText: "“உங்கள் தொழிலுக்கு உதவ, உங்கள் பெயர், புகைப்படம், கைபேசி எண் மற்றும் தொழில் விவரங்களை Yi வைத்திருக்கும். உங்கள் சொந்த சேப்டரும் Yi தேசிய RI குழுவும் அவற்றைப் பார்க்கலாம். மற்ற சேப்டர்களும் பொதுத் திரைகளும் மொத்த எண்ணிக்கைகளை மட்டுமே காட்டும்; உங்கள் பெயரை உங்கள் வருமானத்துடன் ஒருபோதும் காட்டாது.”",
  consentYes: "அவர் சம்மதித்தார்.",
  save: "சேமித்து Yi RI அடையாள எண் பெறுக", saving: "சேமிக்கிறது…",
  logTitle: (n: string) => `${n}: உதவியைப் பதிவு செய்யுங்கள்`, logSteps: "மூன்று எளிய படிகள்",
  kind: "1. என்ன வகை உதவி? *", what: "2. என்ன செய்யப்பட்டது? (ஒரு வரி) *", whatEg: "எ.கா. சேப்டர் கூட்டத்தில் பேக்கேஜிங் பயிற்சியில் கலந்துகொண்டார்",
  when: "3. எப்போது *", people: "கலந்துகொண்டவர்கள்", optional: "விருப்பம்",
  more: "மேலும் (புகைப்படம், குறிப்பு, நிலை)", photo: "புகைப்படம்", note: "குறிப்பு", noteEg: "அவருக்கு என்ன மாறியது? அடுத்து என்ன?",
  moveStage: "நிலையை மாற்று", keepAs: (s: string) => `இப்படியே வைத்திரு (${s})`, saveHelp: "உதவியைச் சேமி",
  biz: {
    "Food and snacks": "உணவு மற்றும் தின்பண்டங்கள்", "Tailoring and garments": "தையல் மற்றும் ஆடைகள்",
    "Handloom and weaving": "கைத்தறி மற்றும் நெசவு", "Handicrafts": "கைவினைப் பொருட்கள்",
    "Dairy and cattle": "பால் மற்றும் கால்நடை", "Farming and produce": "விவசாயம் மற்றும் விளைபொருட்கள்",
    "Poultry and goats": "கோழி மற்றும் ஆடு வளர்ப்பு", "Beauty and wellness": "அழகு மற்றும் நலம்",
    "Shop / retail": "கடை / சில்லறை விற்பனை", "Repair and services": "பழுதுபார்ப்பு மற்றும் சேவைகள்", "Other": "மற்றவை",
  },
  kinds: {
    session: "அமர்வில் கலந்துகொண்டார்", mentoring: "வழிகாட்டுதல்", training: "திறன் பயிற்சி",
    market: "சந்தை / வாங்குபவர் இணைப்பு", finance: "கடன் / நிதி உதவி", scaleup: "விரிவாக்க ஆதரவு", other: "பிற உதவி",
  },
  stages: { onboarded: "இணைந்தவர்", learning: "கற்றல்", growing: "வளர்ச்சி", scaling: "விரிவாக்கம்" },
};

export const dict = (l: Lang): Dict => (l === "ta" ? ta : en);
/** Label lookup that falls back to the English text. */
export const tr = (m: Record<string, string>, key: string, fallback: string) => m[key] ?? fallback;
