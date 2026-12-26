/**
 * Countries an enquiry can come from, with the dialling code used to build the phone number.
 * Names are English: coordinators work in English. India is first; the rest follow alphabetically.
 */
export type Country = { code: string; name: string; dial: string };

const RAW: ReadonlyArray<readonly [string, string, string]> = [
  ["AF", "Afghanistan", "93"], ["AL", "Albania", "355"], ["DZ", "Algeria", "213"], ["AO", "Angola", "244"], ["AR", "Argentina", "54"],
  ["AM", "Armenia", "374"], ["AU", "Australia", "61"], ["AT", "Austria", "43"], ["AZ", "Azerbaijan", "994"], ["BH", "Bahrain", "973"],
  ["BD", "Bangladesh", "880"], ["BE", "Belgium", "32"], ["BJ", "Benin", "229"], ["BT", "Bhutan", "975"], ["BO", "Bolivia", "591"],
  ["BW", "Botswana", "267"], ["BR", "Brazil", "55"], ["BN", "Brunei", "673"], ["BG", "Bulgaria", "359"], ["BF", "Burkina Faso", "226"],
  ["BI", "Burundi", "257"], ["KH", "Cambodia", "855"], ["CM", "Cameroon", "237"], ["CA", "Canada", "1"], ["TD", "Chad", "235"],
  ["CL", "Chile", "56"], ["CN", "China", "86"], ["CO", "Colombia", "57"], ["CG", "Congo", "242"], ["CD", "Congo (DR)", "243"],
  ["CI", "Côte d'Ivoire", "225"], ["HR", "Croatia", "385"], ["CU", "Cuba", "53"], ["CY", "Cyprus", "357"], ["CZ", "Czechia", "420"],
  ["DK", "Denmark", "45"], ["DJ", "Djibouti", "253"], ["EC", "Ecuador", "593"], ["EG", "Egypt", "20"], ["ER", "Eritrea", "291"],
  ["EE", "Estonia", "372"], ["SZ", "Eswatini", "268"], ["ET", "Ethiopia", "251"], ["FJ", "Fiji", "679"], ["FI", "Finland", "358"],
  ["FR", "France", "33"], ["GA", "Gabon", "241"], ["GM", "Gambia", "220"], ["GE", "Georgia", "995"], ["DE", "Germany", "49"],
  ["GH", "Ghana", "233"], ["GR", "Greece", "30"], ["GN", "Guinea", "224"], ["GY", "Guyana", "592"], ["HU", "Hungary", "36"],
  ["IS", "Iceland", "354"], ["ID", "Indonesia", "62"], ["IR", "Iran", "98"], ["IQ", "Iraq", "964"], ["IE", "Ireland", "353"],
  ["IL", "Israel", "972"], ["IT", "Italy", "39"], ["JM", "Jamaica", "1876"], ["JP", "Japan", "81"], ["JO", "Jordan", "962"],
  ["KZ", "Kazakhstan", "7"], ["KE", "Kenya", "254"], ["KW", "Kuwait", "965"], ["KG", "Kyrgyzstan", "996"], ["LA", "Laos", "856"],
  ["LV", "Latvia", "371"], ["LB", "Lebanon", "961"], ["LS", "Lesotho", "266"], ["LR", "Liberia", "231"], ["LY", "Libya", "218"],
  ["LT", "Lithuania", "370"], ["MG", "Madagascar", "261"], ["MW", "Malawi", "265"], ["MY", "Malaysia", "60"], ["MV", "Maldives", "960"],
  ["ML", "Mali", "223"], ["MT", "Malta", "356"], ["MR", "Mauritania", "222"], ["MU", "Mauritius", "230"], ["MX", "Mexico", "52"],
  ["MN", "Mongolia", "976"], ["MA", "Morocco", "212"], ["MZ", "Mozambique", "258"], ["MM", "Myanmar", "95"], ["NA", "Namibia", "264"],
  ["NP", "Nepal", "977"], ["NL", "Netherlands", "31"], ["NZ", "New Zealand", "64"], ["NE", "Niger", "227"], ["NG", "Nigeria", "234"],
  ["NO", "Norway", "47"], ["OM", "Oman", "968"], ["PK", "Pakistan", "92"], ["PS", "Palestine", "970"], ["PY", "Paraguay", "595"],
  ["PE", "Peru", "51"], ["PH", "Philippines", "63"], ["PL", "Poland", "48"], ["PT", "Portugal", "351"], ["QA", "Qatar", "974"],
  ["RO", "Romania", "40"], ["RU", "Russia", "7"], ["RW", "Rwanda", "250"], ["SA", "Saudi Arabia", "966"], ["SN", "Senegal", "221"],
  ["RS", "Serbia", "381"], ["SC", "Seychelles", "248"], ["SL", "Sierra Leone", "232"], ["SG", "Singapore", "65"], ["SO", "Somalia", "252"],
  ["ZA", "South Africa", "27"], ["KR", "South Korea", "82"], ["SS", "South Sudan", "211"], ["ES", "Spain", "34"], ["LK", "Sri Lanka", "94"],
  ["SD", "Sudan", "249"], ["SR", "Suriname", "597"], ["SE", "Sweden", "46"], ["CH", "Switzerland", "41"], ["SY", "Syria", "963"],
  ["TJ", "Tajikistan", "992"], ["TZ", "Tanzania", "255"], ["TH", "Thailand", "66"], ["TL", "Timor-Leste", "670"], ["TG", "Togo", "228"],
  ["TT", "Trinidad and Tobago", "1868"], ["TN", "Tunisia", "216"], ["TR", "Türkiye", "90"], ["TM", "Turkmenistan", "993"], ["UG", "Uganda", "256"],
  ["UA", "Ukraine", "380"], ["AE", "United Arab Emirates", "971"], ["GB", "United Kingdom", "44"], ["US", "United States", "1"], ["UY", "Uruguay", "598"],
  ["UZ", "Uzbekistan", "998"], ["VE", "Venezuela", "58"], ["VN", "Vietnam", "84"], ["YE", "Yemen", "967"], ["ZM", "Zambia", "260"], ["ZW", "Zimbabwe", "263"],
];

export const INDIA: Country = { code: "IN", name: "India", dial: "91" };

export const COUNTRIES: readonly Country[] = [INDIA, ...RAW.map(([code, name, dial]) => ({ code, name, dial }))];

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));

/** The country for a two-letter code (any case), or undefined. */
export const findCountry = (code: string | null | undefined): Country | undefined => BY_CODE.get((code ?? "").trim().toUpperCase());

/**
 * "+<dial><number>" from what a person typed beside a country: spaces, dashes and a leading 0 are ignored;
 * a number already typed with the country code is accepted as it is. Null when it cannot be a real number.
 */
export function composePhone(country: Country, typed: string): string | null {
  const trimmed = typed.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("00")) digits = digits.slice(2);
  const withCode = trimmed.startsWith("+") || trimmed.startsWith("00") || digits.length > country.dial.length + 7;
  if (withCode && digits.startsWith(country.dial)) digits = digits.slice(country.dial.length);
  digits = digits.replace(/^0+/, "");
  const full = `+${country.dial}${digits}`;
  return /^\+[1-9]\d{6,14}$/.test(full) ? full : null;
}
