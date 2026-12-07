// Drafts which main speciality each treatment and procedure belongs to (action register F2).
// Input: taxonomy dump (JSON of taxonomy_nodes). Output: a CSV for review and a JSON the admin screen can load.
// Rules run in order; the first match wins. Anything no rule matches is marked NEEDS REVIEW, never guessed.
const fs = require("fs");

const input = process.argv[2];
const outDir = process.argv[3];
if (!input || !outDir) { console.error("usage: node draft-speciality-mapping.cjs <taxonomy.json> <outDir>"); process.exit(1); }
const nodes = JSON.parse(fs.readFileSync(input, "utf8"));

const S = {
  anaesth: "Anaesthesiology", bariatric: "Bariatric Surgery", cardio: "Cardiology", cts: "Cardiothoracic Surgery",
  colorectal: "Colorectal Surgery", dental: "Dental & Oral Surgery", derm: "Dermatology", ent: "ENT (Ear, Nose & Throat)",
  emergency: "Emergency Medicine", endo: "Endocrinology", gastro: "Gastroenterology", gm: "General Medicine & Internal Medicine",
  gsurg: "General Surgery", gyn: "Gynaecology & Obstetrics", haem: "Haematology", hepato: "Hepatology",
  immuno: "Immunology & Allergy", nephro: "Nephrology", neuro: "Neurology", neurosurg: "Neurosurgery", nutrition: "Nutrition & Dietetics",
  onco: "Oncology", ophth: "Ophthalmology", ortho: "Orthopaedics", paedsurg: "Paediatric Surgery", pmr: "Physical Medicine & Rehabilitation",
  plastic: "Plastic & Reconstructive Surgery", pulmo: "Pulmonology", radiology: "Radiology & Imaging", repro: "Reproductive Medicine & IVF",
  rheum: "Rheumatology", spine: "Spine Surgery", transplant: "Transplant Medicine", uro: "Urology", vascular: "Vascular Surgery",
};

// [pattern, speciality, note]; case-insensitive, matched against the title
const RULES = [
  // specific cases that a broader rule below would otherwise claim
  [/hormone blood|calcium/, S.endo, "hormones and minerals"],
  [/bone biopsy/, S.ortho, "bone"],
  [/aortic stenting|carotid|peripheral angioplasty|peripheral artery/, S.vascular, "blood vessels"],
  // transplants first: they name an organ that other rules would claim
  [/bone marrow|stem cell/, S.haem, "blood and marrow"],
  [/heart.*transplant|heart-lung|ventricular assist|\bvad\b|ecmo|extracorporeal/, S.cts, "heart surgery"],
  [/kidney transplant|dialysis|fistula creation|renal biopsy|kidney biopsy|kidney function|peritoneal/, S.nephro, "kidney"],
  [/liver transplant|liver function|hepat/, S.hepato, "liver"],
  [/lung transplant|lung resection|thoracoscopy|mediastinoscopy|lung biopsy|pleural|thoracentesis|bronchoscopy/, S.pulmo, "lung and chest"],
  [/corneal|lasik|cataract|glaucoma|retinal|retinopathy|eye exam/, S.ophth, "eye"],
  // brain, nerves, spine
  [/gamma knife|stereotactic|craniotomy|brain|burr hole|aneurysm clipping|endovascular coiling|avm|cerebral|ventriculostomy|third ventriculostomy|\bshunt|csf|external ventricular|lumboperitoneal|microvascular decompression|glycerol rhizotomy|percutaneous balloon|neurectomy|deep brain/, S.neurosurg, "brain and nerve surgery"],
  [/eeg|evoked potential|electromyography|\bemg\b|nerve conduction|lumbar puncture|polysomnography|sleep study|stroke thrombectomy/, S.neuro, "nervous system tests"],
  [/spinal fusion|microdiscectomy|discography|mri spine|ct scan spine|myelogram/, S.spine, "spine"],
  // heart and blood vessels
  [/cabg|bypass surgery|coronary artery bypass|cardiopulmonary bypass|valve|mitral|aortic valve|tavi|heart valve|cardiac catheter|angioplasty|stenting|pacemaker|icd implant|electrophysiology|holter|event monitor|stress test|\btmt\b|echocardio|echocardiogram|cardiac mri|ecg|defibrillation|atherectomy|percutaneous coronary|radiofrequency ablation|stent placement/, S.cardio, "heart"],
  [/aneurysm repair|aortic stenting|carotid|peripheral|vein|sclerotherapy|venography|doppler|embolization|lymphangio|amputation/, S.vascular, "blood vessels"],
  // cancer
  [/chemotherapy|radiotherapy|radiation therapy|immunotherapy|targeted therapy|cancer|tumor|tumour|mastectomy|oral cancer|lymph node|clinical breast|mammography|breast mri|breast ultrasound|pet scan|prostate biopsy|prostatectomy/, S.onco, "cancer"],
  // women, birth, fertility
  [/ivf|icsi|iui|intrauterine insemination|embryo|egg freezing|sperm|semen|ovarian|ovulation|fertility|hysterosalpingography|\bhsg\b|laparoscopy for infertility/, S.repro, "fertility"],
  [/delivery|caesarean|childbirth|epidural|induction of labor|postpartum|hysterectomy|hysteroscopy|pap smear|pelvic ultrasound|ultrasound pelvis|folic acid|hormone therapy/, S.gyn, "women and birth"],
  // kidneys, urine, urology
  [/lithotripsy|cystoscopy|ureteroscopy|urodynamic|vasectomy|circumcision|varicocelectomy|urinalysis|urine test|kidney ultrasound/, S.uro, "urinary system"],
  // stomach, gut, weight
  [/bariatric|gastric|sleeve|biliopancreatic|gastroplasty|gastrectomy|weight loss|weight management|intragastric|gastric balloon|adjustable/, S.bariatric, "weight-loss surgery"],
  [/ercp|endoscopy|colonoscopy|mrcp|gastrostomy|stool test/, S.gastro, "digestive system"],
  [/hernia|appendectomy|cholecystectomy|gallbladder|piles|laparoscopy|robotic surgery|biopsy|wound|debridement|dressing|thyroidectomy/, S.gsurg, "general surgery"],
  // ear, nose, throat
  [/tonsillectomy|adenoidectomy|sinus|septoplasty|turbinate|nasal surgery|myringotomy|tympanoplasty|audiometry|uvulopalatopharyngoplasty|cochlear|rhinoplasty|tracheostomy|oral appliance/, S.ent, "ear, nose, throat"],
  // bones and joints
  [/knee|hip replacement|joint replacement|acl|meniscus|rotator cuff|ligament|arthroscopy|fracture|orthopaedic|bone biopsy|prosthetic limb|pain management injections|nerve block/, S.ortho, "bones and joints"],
  [/physiotherapy|physical therapy|rehabilitation/, S.pmr, "rehabilitation"],
  // skin, cosmetic
  [/hair transplant|hair loss|scalp micropigmentation|botox|chemical peel|microdermabrasion|mesotherapy|laser|mole removal|patch testing|prp|platelet rich/, S.derm, "skin and hair"],
  [/liposuction|facelift|breast reconstruction|cleft lip|reconstruct|skin graft|burn care|scar revision/, S.plastic, "cosmetic and reconstructive"],
  // teeth
  [/dental|tooth|teeth|root canal|braces|denture|crown|gum grafting|scaling|wisdom|jaw surgery|oral/, S.dental, "teeth and mouth"],
  // food and nutrition
  [/diet|nutrition|meal plan|vitamin|iron infusion/, S.nutrition, "nutrition"],
  // allergy and immune
  [/allerg|food challenge|immunosuppression|ana test|rheumatoid|autoimmune|crp test|esr test/, S.immuno, "allergy and immune"],
  // blood
  [/transfusion|coagulation|hemoglobin|ferritin|iron studies|electrophoresis|plasma|platelet|complete blood count|blood test/, S.haem, "blood"],
  // hormones and sugar
  [/thyroid function|hba1c|glucose|diabetes|calcium|hormone blood|electrolyte/, S.endo, "hormones and sugar"],
  // lungs, breathing
  [/spirometry|pulmonary function|cpap|nebuliz|oxygen therapy|pulse oximetry|abg|blood gas|ventilat/, S.pulmo, "breathing"],
  // emergency and ICU
  [/icu|critical care|cpr|first aid/, S.emergency, "emergency"],
  [/epidural anesthesia/, S.anaesth, "anaesthesia"],
  // imaging
  [/\bmri\b|mra\b|ct scan|ct angiography|x-ray|ultrasound|angiogra|spect|bone density|abdominal ultrasound|dsa/, S.radiology, "imaging"],
  // general
  [/health checkup|vaccination|immunisation|genetic|dna sequencing|organ matching|stem|biopsy/, S.gm, "general medicine"],
  [/liver|kidney|urine|stool|blood|test|analysis/, S.gm, "general tests"],
];

const targets = nodes.filter((n) => n.type === "treatment" || n.type === "procedure" || n.type === "pathology" || n.type === "radiology" || n.type === "service");
const specialties = new Map(nodes.filter((n) => n.type === "specialty").map((n) => [n.title, n]));

const rows = targets.map((n) => {
  const hit = RULES.find(([re]) => re.test(n.title.toLowerCase()));
  const speciality = hit ? hit[1] : null;
  if (speciality && !specialties.has(speciality)) throw new Error("rule names a speciality that does not exist: " + speciality);
  return { id: n.id, slug: n.slug, type: n.type, title: n.title, speciality, note: hit ? hit[2] : "NEEDS REVIEW", specialityId: speciality ? specialties.get(speciality).id : null };
});

const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
fs.writeFileSync(`${outDir}/speciality-mapping-draft.csv`, ["type,title,proposed speciality,reason", ...rows.map((r) => [r.type, r.title, r.speciality ?? "NEEDS REVIEW", r.note].map(esc).join(","))].join("\n"));
fs.writeFileSync(`${outDir}/speciality-mapping-draft.json`, JSON.stringify(rows));
// the admin screen shows this as the proposal, matched by slug so it survives a database reload
if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify(rows.map((r) => ({ slug: r.slug, speciality: r.speciality }))) + "\n");

const bySpec = {};
for (const r of rows) bySpec[r.speciality ?? "NEEDS REVIEW"] = (bySpec[r.speciality ?? "NEEDS REVIEW"] || 0) + 1;
console.log("total items:", rows.length, "| mapped:", rows.filter((r) => r.speciality).length, "| needs review:", rows.filter((r) => !r.speciality).length);
console.log(Object.entries(bySpec).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join("\n"));
console.log("NEEDS REVIEW:", rows.filter((r) => !r.speciality).map((r) => r.title).join(" | "));
