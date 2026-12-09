/**
 * Language-aware search (plan item 29): what patients type in their own language, matched to the approved
 * specialities, so a search in Hindi or Bengali lands on the same pages as one in English.
 * The words below are everyday terms, written with AI help and not yet reviewed by native speakers.
 */

/** speciality slug (as on the speciality pages) -> everyday words in the site's languages */
export const SPECIALITY_TERMS: Record<string, string[]> = {
  cardiology: ["heart", "cardiac", "cardio", "हृदय", "दिल", "हार्ट", "হৃদরোগ", "হার্ট", "হৃদয়", "இதயம்", "இருதய", "గుండె", "హృదయ", "ಹೃದಯ", "ഹൃദയ", "قلب", "හෘද"],
  orthopaedics: ["bone", "joint", "knee", "ortho", "हड्डी", "जोड़", "घुटने", "हाडे", "सांधे", "गुडघा", "হাড়", "জয়েন্ট", "হাঁটু", "எலும்பு", "மூட்டு", "ఎముక", "కీళ్ల", "ಮೂಳೆ", "ಕೀಲು", "എല്ല്", "സന്ധി", "عظام", "مفاصل", "අස්ථි", "සන්ධි"],
  neurology: ["brain", "nerve", "neuro", "दिमाग", "मस्तिष्क", "नस", "मेंदू", "মস্তিষ্ক", "স্নায়ু", "மூளை", "நரம்பு", "మెదడు", "నరాల", "ಮೆದುಳು", "ನರ", "തലച്ചോർ", "നാഡി", "أعصاب", "دماغ", "මොළ", "ස්නායු"],
  oncology: ["cancer", "tumour", "tumor", "कैंसर", "कर्क रोग", "कर्करोग", "कॅन्सर", "ক্যান্সার", "புற்றுநோய்", "క్యాన్సర్", "ಕ್ಯಾನ್ಸರ್", "കാൻസർ", "سرطان", "أورام", "පිළිකා"],
  dermatology: ["skin", "derma", "acne", "त्वचा", "चर्म", "ত্বক", "চর্ম", "தோல்", "చర్మ", "ಚರ್ಮ", "ത്വക്ക്", "ചർമ", "جلد", "جلدية", "සම"],
  gastroenterology: ["stomach", "liver", "digestive", "पेट", "लिवर", "पाचन", "पोट", "यकृत", "পেট", "লিভার", "வயிறு", "கல்லீரல்", "కడుపు", "కాలేయ", "ಹೊಟ್ಟೆ", "ಯಕೃತ್ತು", "വയറ്", "കരൾ", "معدة", "كبد", "هضم", "බඩ", "අක්මා"],
  gynaecology: ["women", "pregnancy", "maternity", "gynae", "स्त्री रोग", "प्रसूति", "गर्भ", "स्त्रीरोग", "प्रसूती", "স্ত্রীরোগ", "গর্ভ", "প্রসূতি", "மகப்பேறு", "பெண்கள் நல", "స్త్రీ", "గర్భ", "ಸ್ತ್ರೀರೋಗ", "ಗರ್ಭ", "സ്ത്രീരോഗ", "ഗർഭ", "نساء", "ولادة", "කාන්තා", "ප්‍රසව"],
  urology: ["urine", "urinary", "prostate", "मूत्र", "মূত্র", "சிறுநீர்", "మూత్ర", "ಮೂತ್ರ", "മൂത്ര", "مسالك", "මුත්‍ර"],
  nephrology: ["kidney", "dialysis", "किडनी", "गुर्दा", "मूत्रपिंड", "কিডনি", "বৃক্ক", "சிறுநீரகம்", "మూత్రపిండ", "కిడ్నీ", "ಮೂತ್ರಪಿಂಡ", "ಕಿಡ್ನಿ", "വൃക്ക", "كلى", "වකුගඩු"],
  ophthalmology: ["eye", "cataract", "आँख", "आंख", "नेत्र", "डोळे", "डोळा", "চোখ", "নেত্র", "கண்", "కన్ను", "కంటి", "ಕಣ್ಣು", "കണ്ണ്", "عيون", "عين", "ඇස්"],
  paediatrics: ["child", "children", "kids", "pediatric", "paediatric", "बच्चों", "शिशु", "लहान मुलां", "बालरोग", "শিশু", "குழந்தை", "పిల్లల", "ಮಕ್ಕಳ", "കുട്ടികളുടെ", "أطفال", "ළමා"],
  psychiatry: ["mental", "depression", "anxiety", "मानसिक", "मनोरोग", "মানসিক", "மனநல", "మానసిక", "ಮಾನಸಿಕ", "മാനസിക", "نفسي", "මානසික"],
  pulmonology: ["lung", "asthma", "breathing", "फेफड़े", "सांस", "दमा", "फुफ्फुस", "श्वसन", "ফুসফুস", "শ্বাস", "நுரையீரல்", "ఊపిరితిత్తుల", "ಶ್ವಾಸಕೋಶ", "ശ്വാസകോശ", "رئة", "صدر", "පෙනහළු"],
  endocrinology: ["diabetes", "thyroid", "hormone", "मधुमेह", "थायराइड", "शुगर", "थायरॉईड", "ডায়াবেটিস", "থাইরয়েড", "நீரிழிவு", "தைராய்டு", "మధుమేహ", "థైరాయిడ్", "ಮಧುಮೇಹ", "ಥೈರಾಯ್ಡ್", "പ്രമേഹ", "തൈറോയ്ഡ്", "سكري", "غدد", "දියවැඩියා"],
  ent: ["ear", "nose", "throat", "ent", "कान", "नाक", "गला", "घसा", "কান", "নাক", "গলা", "காது", "மூக்கு", "தொண்டை", "చెవి", "ముక్కు", "గొంతు", "ಕಿವಿ", "ಮೂಗು", "ಗಂಟಲು", "ചെവി", "മൂക്ക്", "തൊണ്ട", "أذن", "أنف", "حنجرة", "කන", "නාසය", "උගුර"],
};

const isLatin = (term: string) => /^[a-z ]+$/.test(term);

/** Lower case, punctuation to spaces, so "Heart-pain!" and "heart pain" compare equal. */
const clean = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();

/**
 * The specialities a typed phrase points to, in any of the site's languages. Latin words must match whole
 * words ("ear" never matches "heart"); other scripts match inside a word, as those languages join words.
 */
export function specialitiesFromText(text: string): string[] {
  const normalised = clean(text);
  if (!normalised) return [];
  const padded = ` ${normalised} `;
  const found: string[] = [];
  for (const [slug, terms] of Object.entries(SPECIALITY_TERMS)) {
    const hit = terms.some((term) => (isLatin(term) ? padded.includes(` ${term} `) : normalised.includes(term)));
    if (hit) found.push(slug);
  }
  return found;
}

/** Language names as doctors' profiles list them, for the "speaks my language" filter. */
export const SPOKEN_LANGUAGES: Record<string, string> = {
  en: "English", hi: "Hindi", mr: "Marathi", ta: "Tamil", bn: "Bengali", ml: "Malayalam", kn: "Kannada", te: "Telugu", ar: "Arabic", si: "Sinhala",
};

/** A language name from a request, accepted only if it is one the site knows (a code like "bn" also works). */
export function spokenLanguage(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const byCode = SPOKEN_LANGUAGES[trimmed.toLowerCase()];
  if (byCode) return byCode;
  return Object.values(SPOKEN_LANGUAGES).find((name) => name.toLowerCase() === trimmed.toLowerCase()) ?? null;
}
