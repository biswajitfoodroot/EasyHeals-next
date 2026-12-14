/**
 * English text of the country, treatment and guide pages.
 *
 * REVIEW GATE: a page is public only when `review` names who approved it and when.
 * Until then it opens only in design review mode and is left out of the sitemap.
 * Keep wording general: no success claims, fees or visa timelines without a source.
 */
export type MtPageContent = {
  slug: string;
  kind: "country" | "treatment" | "guide";
  /** set by the medical and legal reviewers when the page is approved */
  review: { by: string; on: string } | null;
  updated: string;
  title: string;
  description: string;
  /** short direct answer shown first (about 40–60 words) */
  answer: string;
  sections: { heading: string; paragraphs?: string[]; bullets?: string[]; officialVisaLink?: boolean }[];
  faqs: { question: string; answer: string }[];
  countryId?: string;
  treatmentId?: string;
  /** shown only in design review mode: facts still to be confirmed before approval */
  toConfirm?: string[];
};

const UPDATED = "2026-12-01";

// ── Countries ────────────────────────────────────────────────────────────────

function country(
  countryId: string,
  name: string,
  ask: string[],
  extra: MtPageContent["sections"] = [],
  toConfirm: string[] = [],
): MtPageContent {
  return {
    slug: countryId,
    kind: "country",
    countryId,
    review: null,
    updated: UPDATED,
    title: `Medical treatment in India for patients from ${name}`,
    description: `How patients from ${name} can plan treatment in India: questions for the hospital, visa checks, payment safety and follow-up.`,
    answer: `Patients from ${name} can send EasyHeals a free enquiry before travelling. A coordinator who works in English and Bengali helps you ask a hospital in India for a review of your records, an itemised estimate and visit details. Check current visa rules on the official portal, and pay treatment fees only to the hospital.`,
    sections: [
      { heading: "Questions to ask the hospital", bullets: ask },
      ...extra,
      {
        heading: "Visa and entry",
        paragraphs: [
          "Rules depend on your passport and can change. Confirm the visa category, documents and entry route before you pay for travel. Each companion needs to meet the rules for attendants.",
        ],
        officialVisaLink: true,
      },
      {
        heading: "Money and safety",
        bullets: [
          "Ask the hospital for the estimate in writing, with what is and is not included.",
          "Pay treatment fees only to the hospital’s official account.",
          "Do not pay treatment fees to a partner or into any personal account.",
        ],
      },
      {
        heading: "Before you return home",
        bullets: [
          "Collect a discharge summary and medication list.",
          "Ask for a handover letter for your doctor at home.",
          "Agree your follow-up dates and whom to contact if you have a problem.",
        ],
      },
    ],
    faqs: [
      { question: `Can EasyHeals help in my language if I am from ${name}?`, answer: "EasyHeals coordinates in English and Bengali. Tell us which language you need, and ask the hospital to confirm whether it can arrange an interpreter." },
      { question: "Is the first enquiry free?", answer: "Yes. No payment or account is needed for the first enquiry. Treatment is paid directly to the hospital." },
    ],
    toConfirm,
  };
}

const countries: MtPageContent[] = [
  country("bangladesh", "Bangladesh", [
    "Can you arrange a Bengali interpreter?",
    "Can a specialist review my reports or speak to me by video before I travel?",
    "What is the likely length of stay, and what accommodation is nearby for my companion?",
  ], [
    {
      heading: "Current visa situation",
      paragraphs: [
        "Visa arrangements for patients from Bangladesh have changed at times since 2024. Check the present position with the official Indian visa service before spending money on travel.",
        "If you cannot travel yet, ask the hospital whether a video consultation is possible so that planning can continue.",
      ],
    },
  ], ["Current Bangladesh visa position, with a checked date and source"]),
  country("nigeria", "Nigeria", [
    "Will a doctor review my records before I book travel?",
    "Can I have an itemised estimate in writing, and how can I pay from abroad?",
    "Which documents can you give my family, employer or insurer who is funding the visit?",
  ]),
  country("kenya", "Kenya", [
    "Can a specialist review my records or speak with me before I travel?",
    "What are the estimate, accommodation options and expected length of stay?",
    "Will I receive a written follow-up plan for my clinician in Kenya?",
  ]),
  country("iraq", "Iraq", [
    "Can you confirm an Arabic interpreter, and document translation if needed?",
    "What companion accommodation, food and prayer facilities are available?",
    "If a sponsor is paying, which documents do they need before I commit?",
  ]),
  country("oman", "Oman", [
    "Does my insurer or sponsor need to approve the hospital in advance?",
    "Can you confirm interpreter, food and companion arrangements?",
    "How will I receive the discharge summary and follow-up plan before I fly home?",
  ]),
  country("united-kingdom", "the United Kingdom", [
    "What are the treating clinician’s qualifications, and may I have an itemised estimate?",
    "Who is responsible if there is a complication, before and after I return?",
    "Will I receive a written aftercare plan and a handover letter for my GP?",
  ], [
    {
      heading: "Insurance and aftercare",
      paragraphs: [
        "Check with your insurer whether planned treatment abroad and its complications are covered. Speak to your GP before you travel, and ask what follow-up is available to you at home.",
      ],
    },
  ]),
];
// The slug for the United Kingdom is also its country id.

// ── Treatments ───────────────────────────────────────────────────────────────

function treatment(
  slug: string,
  treatmentId: string,
  name: string,
  assess: string,
  records: string[],
  questions: string[],
): MtPageContent {
  const restricted = treatmentId === "transplant" || treatmentId === "fertility";
  return {
    slug,
    kind: "treatment",
    treatmentId,
    review: null,
    updated: UPDATED,
    title: `${name} in India: how to plan your visit`,
    description: `Plan ${name.toLowerCase()} in India: records to prepare, questions for the hospital, costs to check, and follow-up.`,
    answer: restricted
      ? `For ${name.toLowerCase()}, the treating hospital assesses eligibility and is responsible for the legal and government clearances that apply. EasyHeals passes your enquiry to the hospital’s team and gives no price range or promise. Prepare your medical records and ask which approvals are needed before planning travel.`
      : `To plan ${name.toLowerCase()} in India, ask a hospital specialist to review your records first. The hospital explains suitable options, the expected stay and a written estimate. The exact cost is given by the hospital after a doctor’s consultation. EasyHeals helps you enquire free of charge and does not provide medical advice.`,
    sections: [
      { heading: "What happens first", paragraphs: [assess, "A qualified doctor at the treating hospital decides whether any treatment is suitable for you."] },
      { heading: "Records to prepare", bullets: records },
      { heading: "Questions to ask the hospital", bullets: questions },
      {
        heading: "Risks, stay and recovery",
        paragraphs: [
          "Every treatment carries risks, and recovery differs between patients. Ask the treating doctor to explain the risks, the alternatives, how long you should stay in India and when it is safe to fly.",
        ],
      },
      {
        heading: "Follow-up",
        paragraphs: ["Before discharge, agree your follow-up dates and an emergency contact, and take your discharge summary and medication list home."],
      },
    ],
    faqs: [
      { question: "Does EasyHeals recommend a treatment?", answer: "No. EasyHeals helps you contact hospitals. Your treating doctor gives medical advice and decides your treatment." },
      restricted
        ? { question: "Who handles approvals?", answer: "The treating hospital is responsible for assessing eligibility and for the legal and government clearances. Ask it to explain them in writing." }
        : { question: "Is the price range a quote?", answer: "No. Any range is indicative only. The exact cost is given by the hospital after your doctor consultation and may change with your condition and treatment plan." },
    ],
    toConfirm: restricted ? ["Legal review of approval, donor and eligibility wording for foreign patients"] : ["Medical review of this page"],
  };
}

const treatments: MtPageContent[] = [
  treatment("cardiac-surgery", "cardiac", "Cardiac care",
    "A cardiac team reviews your existing reports and explains whether more tests are needed before deciding on any procedure.",
    ["Recent ECG and echocardiogram reports", "Angiography reports and images, if you have them", "Current medicines and other health conditions"],
    ["Which tests will be repeated in India?", "What do the estimate and hospital stay include?", "Who will advise my doctor at home?"]),
  treatment("cancer-treatment", "cancer", "Cancer care",
    "An oncology team reviews your diagnosis and previous care, and may ask for pathology material to be checked again.",
    ["Biopsy and pathology reports", "Scan reports and images", "A summary of treatment received so far"],
    ["Can the team give a second opinion before I travel?", "How long is each stage, and which can happen near home?", "How will care be coordinated with my doctor at home?"]),
  treatment("knee-replacement", "orthopaedics", "Orthopaedic care",
    "An orthopaedic specialist reviews your symptoms and imaging and explains surgical and non-surgical options.",
    ["Recent X-rays or MRI reports", "Details of earlier treatment", "Current medicines and other health conditions"],
    ["Which implant is proposed, and is it included in the estimate?", "How much physiotherapy is included?", "When is it safe to fly home?"]),
  treatment("neuro-spine", "neuro-spine", "Neuro and spine care",
    "A neuro or spine specialist reviews your scans and symptoms before explaining the options and the recovery plan.",
    ["MRI or CT reports and images", "A history of symptoms", "Current medicines and earlier operations"],
    ["Can you review my existing scans?", "What support will I need during the stay?", "What rehabilitation should I arrange at home?"]),
  treatment("transplant", "transplant", "Transplant care",
    "The hospital’s transplant team explains assessment, donor requirements and the approvals that apply to foreign patients.",
    ["A summary of your diagnosis and recent test results", "Details of any proposed donor, as the hospital requests", "Passport and relationship documents, shared only through the hospital’s process"],
    ["Which approvals are needed, and who applies for them?", "What are the donor requirements?", "How long might the whole process take?"]),
  treatment("fertility", "fertility", "Fertility care",
    "The hospital’s fertility team explains which services you may be eligible for and what the law requires.",
    ["Previous fertility test results", "Details of earlier treatment", "Identity and marriage documents, if the hospital asks for them"],
    ["Which eligibility rules apply to me as a foreign patient?", "Which documents are required?", "How many visits are needed?"]),
];

// ── Guides ───────────────────────────────────────────────────────────────────

const guide = (page: Omit<MtPageContent, "kind" | "review" | "updated">): MtPageContent => ({ ...page, kind: "guide", review: null, updated: UPDATED });

const guides: MtPageContent[] = [
  guide({
    slug: "how-it-works",
    title: "How planning treatment in India works",
    description: "The five steps from a free enquiry to follow-up at home, and who is responsible for each.",
    answer: "Send a free enquiry with your country, treatment interest and phone number. A coordinator replies in English or Bengali within 12 hours, including weekends and holidays, and helps you ask a hospital for a review. The hospital gives medical advice, the estimate and treatment. You pay the hospital directly and leave with a follow-up plan.",
    sections: [
      { heading: "The steps", bullets: ["Tell us your needs.", "A coordinator helps you contact a hospital for review.", "The hospital sends its estimate; you check visa, travel and stay.", "You receive care at the hospital.", "You follow up from home."] },
      { heading: "Who does what", bullets: ["EasyHeals coordinates your enquiry.", "The hospital gives medical advice, sets prices, bills and treats.", "Government authorities decide visas and any required approvals."] },
    ],
    faqs: [{ question: "How quickly will someone reply?", answer: "Within 12 hours, including weekends and holidays." }],
  }),
  guide({
    slug: "visa-guide",
    title: "India medical visa: what to check",
    description: "General guidance on checking medical and attendant visas for India, with the official portal.",
    answer: "India offers visas for medical treatment and for attendants travelling with a patient. Eligibility, documents and the way to apply depend on your passport and can change. Check the official Indian visa portal or your nearest Indian mission before paying for travel, and ask the hospital whether it can provide an invitation letter.",
    sections: [
      { heading: "Checklist", bullets: ["Find the visa category and entry route for your passport.", "Ask the hospital about an invitation letter.", "Check each attendant’s eligibility and documents separately.", "Check passport validity.", "Ask what to do if treatment takes longer than planned."], officialVisaLink: true },
      { heading: "If your visa is delayed or refused", paragraphs: ["Ask whether the hospital can continue planning by video. Tell your coordinator, and do not pay for travel until the visa is issued."] },
      { heading: "Your nationality", paragraphs: ["If the portal does not clearly cover your situation, send an enquiry. A coordinator will tell you whom to ask."] },
    ],
    faqs: [{ question: "Does EasyHeals issue visas?", answer: "No. Only the Indian authorities decide visa applications." }],
    toConfirm: ["Choose the visa content approach; confirm attendant rules against an official source"],
  }),
  guide({
    slug: "cost-guide",
    title: "Understanding treatment costs in India",
    description: "What an estimate should cover, common extra costs, and how EasyHeals shows indicative ranges.",
    answer: "The treating hospital sets the price and gives the exact cost after a doctor’s consultation. Any range shown by EasyHeals is indicative, approved by a hospital and dated; it is not a quote. Ask for a written breakdown and budget separately for travel, accommodation, companions and unexpected extra care.",
    sections: [
      { heading: "Ask what the estimate includes", bullets: ["Consultations and tests", "The procedure and the team’s fees", "Room type and number of nights", "Implants, medicines and blood products"] },
      { heading: "Costs often not included", bullets: ["Flights and local travel", "Accommodation and food for companions", "Extra nights or intensive care", "Treatment of complications", "Follow-up after you go home"] },
      { heading: "If the plan changes", paragraphs: ["Ask the hospital how it will tell you about changes in cost, and whether your approval is needed first."] },
    ],
    faqs: [{ question: "Does EasyHeals bill for treatment?", answer: "No. EasyHeals does not set treatment prices or bill for treatment." }],
  }),
  guide({
    slug: "payment-safety",
    title: "Paying safely for treatment",
    description: "Pay the hospital directly and avoid common payment scams.",
    answer: "Pay treatment fees only to the treating hospital through its official account. EasyHeals does not collect treatment fees and never asks you to pay into a personal account. Confirm account details directly with the hospital, keep every receipt, and stop if anyone pressures you to pay quickly or privately.",
    sections: [
      { heading: "Before you pay", bullets: ["Confirm the account details by calling the hospital on a number from its official website.", "Check that the account is in the hospital’s name.", "Ask about the deposit, refunds and accepted currencies."] },
      { heading: "Warning signs", bullets: ["A request to pay a person or agent", "A changed account number sent by message", "A promise of guaranteed treatment results or a guaranteed visa"] },
    ],
    faqs: [{ question: "Should I pay a local partner?", answer: "Do not pay treatment fees to a partner. Pay only the hospital’s official account." }],
  }),
  guide({
    slug: "trust",
    title: "Trust centre: how EasyHeals works with patients",
    description: "How EasyHeals earns money, how hospitals are listed, your data, your rights and how to complain.",
    answer: "The first enquiry is free. EasyHeals is a coordinator, not a medical provider: the hospital advises, prices, bills and treats. Hospitals are chosen by the EasyHeals team from its hospital directory, and your enquiry comes to EasyHeals. Local partners may receive a commission. Any new fee will be explained before you decide.",
    sections: [
      { heading: "How EasyHeals earns", bullets: ["The first enquiry is free.", "EasyHeals may offer an optional paid registration service; the fee, what it covers and refund terms are shown before you decide.", "Local partners may receive a commission from EasyHeals.", "If hospitals start paying EasyHeals a referral fee, this page will say so first. Hospital options are not ordered by any fee."] },
      { heading: "How hospitals are listed", bullets: ["The EasyHeals team chooses hospitals from the EasyHeals hospital directory.", "Your enquiry comes to EasyHeals, and a coordinator helps you connect with the hospital.", "Accreditation is shown only while the recorded validity has not expired."] },
      { heading: "Your information", bullets: ["We use your enquiry details to contact you about your request.", "Contact details are stored encrypted, and staff views of them are recorded.", "Your information is processed in connection with care in India.", "You may ask to see, correct or delete your information."] },
      { heading: "Your rights as a patient", bullets: ["To a clear explanation of treatment, risks and costs from the hospital", "To a written estimate", "To refuse or stop, and to seek another opinion", "To complain without it affecting your care"] },
      { heading: "Medical disclaimer", paragraphs: ["Information on these pages is general. Outcomes are not guaranteed, and a doctor decides your treatment."] },
    ],
    faqs: [{ question: "Are hospital options ranked by commission?", answer: "No. Hospital options are not ordered by any fee." }],
    toConfirm: [
      "Whether any hospital currently pays EasyHeals for international patients",
      "Named privacy contact and how to send a data request",
      "Complaint contact, response time and escalation",
      "Legal review of the data and cross-border transfer wording",
    ],
  }),
  guide({
    slug: "faq",
    title: "Medical treatment in India: common questions",
    description: "Answers about enquiries, costs, visas, language, partners and follow-up.",
    answer: "EasyHeals helps international patients enquire about treatment in India free of charge, with replies in English or Bengali within 12 hours. Hospitals give medical advice and exact costs after reviewing your case. Check visa rules with official sources, pay only the hospital for treatment, and arrange follow-up before you return home.",
    sections: [],
    faqs: [
      { question: "Does it cost anything to enquire?", answer: "No. The first enquiry is free and needs no account." },
      { question: "Who decides my treatment and price?", answer: "The treating hospital, after a clinician reviews your case." },
      { question: "Which languages are supported?", answer: "EasyHeals coordinates in English and Bengali. Hospitals confirm interpreter arrangements." },
      { question: "Can a family member travel with me?", answer: "Attendant visas have their own rules. Check the official portal or the Indian mission for your passport." },
      { question: "What is a local partner?", answer: "A person or organisation authorised by EasyHeals to help patients near where they live. Partners may receive a commission. Never pay them treatment fees." },
    ],
  }),
];

export const MT_PAGES_EN: MtPageContent[] = [...countries, ...treatments, ...guides];
