/**
 * Common minor illnesses, and the words people use for their symptoms. This is only where the guess
 * starts: every signed note of the place then counts for more than this list. The numbers are our own
 * choice, explained in docs/ENGINE.md. It is not medical advice.
 */
export interface Symptom {
  id: string;
  nameAr: string;
  nameEn: string;
  /** Any of these, in either language, in any common spelling. */
  words: string[];
  /** Needs a doctor at once, so no minor illness is offered beside it. */
  isDanger?: true;
}

const symptom = (id: string, nameAr: string, nameEn: string, words: string): Symptom => ({
  id,
  nameAr,
  nameEn,
  words: words.split('|'),
});
const danger = (id: string, nameAr: string, nameEn: string, words: string): Symptom => ({
  ...symptom(id, nameAr, nameEn, words),
  isDanger: true,
});

export const symptoms: Symptom[] = [
  symptom('fever', 'سخونية', 'Fever', 'سخونيه|سخونه|سخن|حراره|حمى|fever|feverish|high temperature|febrile'),
  symptom('cough', 'كحة', 'Cough', 'كحه|يكح|بيكح|سعال|cough|coughing'),
  symptom('phlegm', 'بلغم', 'Phlegm', 'بلغم|phlegm|sputum|productive cough'),
  symptom('runny', 'رشح', 'Runny nose', 'رشح|زكام|انف يسيل|سيلان انف|runny nose|rhinorrhea|rhinorrhoea'),
  symptom(
    'blocked',
    'انسداد الأنف',
    'Blocked nose',
    'انسداد انف|انف مسدود|مناخير مسدوده|blocked nose|stuffy nose|congestion',
  ),
  symptom('sneeze', 'عطس', 'Sneezing', 'عطس|يعطس|بيعطس|sneezing|sneeze'),
  symptom(
    'throat',
    'ألم الحلق',
    'Sore throat',
    'الم حلق|وجع زور|التهاب زور|وجع حلق|احتقان حلق|احتقان زور|sore throat|throat pain',
  ),
  symptom(
    'swallow',
    'صعوبة البلع',
    'Painful swallowing',
    'صعوبه بلع|الم بلع|الم عند بلع|وجع عند بلع|painful swallowing|difficulty swallowing|odynophagia',
  ),
  symptom(
    'tonsils',
    'صديد أو تضخم باللوز',
    'Swollen tonsils',
    'تضخم لوز|صديد لوز|لوز ملتهبه|swollen tonsils|tonsillar exudate|pus on tonsils',
  ),
  symptom(
    'aches',
    'تكسير بالجسم',
    'Body aches',
    'تكسير|الم جسم|الم عضلات|وجع جسم|وجع عضلات|body aches|muscle aches|muscle pain|myalgia',
  ),
  symptom('chills', 'رعشة', 'Chills', 'رعشه|قشعريره|chills|shivering'),
  symptom('tired', 'إرهاق', 'Tiredness', 'ارهاق|تعب عام|خمول بسيط|tiredness|fatigue|tired'),
  symptom('headache', 'صداع', 'Headache', 'صداع|headache'),
  symptom(
    'halfHead',
    'صداع نصفي أو نابض',
    'One-sided or throbbing headache',
    'صداع نصفي|صداع نابض|one sided headache|throbbing headache',
  ),
  symptom(
    'light',
    'ضيق من الضوء',
    'Light hurts',
    'ضيق من ضوء|حساسيه ضوء|photophobia|sensitive to light|light sensitivity',
  ),
  symptom(
    'face',
    'ألم الوجه أو الجيوب',
    'Face pain',
    'الم وجه|الم جيوب|ضغط جيوب|face pain|facial pain|sinus pain|sinus pressure',
  ),
  symptom('ear', 'ألم الأذن', 'Ear pain', 'الم اذن|وجع اذن|وجع ودن|earache|ear pain|pulling ear|tugging ear'),
  symptom(
    'discharge',
    'إفراز من الأذن',
    'Ear discharge',
    'افراز اذن|افراز من اذن|صديد اذن|ear discharge|discharge from ear',
  ),
  symptom('diarrhoea', 'إسهال', 'Diarrhoea', 'اسهال|diarrhoea|diarrhea|loose stools'),
  symptom('vomit', 'قيء', 'Vomiting', 'قيء|قي|ترجيع|يرجع|بيرجع|استفراغ|vomiting|vomited'),
  symptom('nausea', 'غثيان', 'Nausea', 'غثيان|nausea'),
  symptom(
    'belly',
    'ألم البطن',
    'Belly pain',
    'الم بطن|وجع بطن|مغص|abdominal pain|stomach pain|belly pain|tummy pain|cramps',
  ),
  symptom('constipation', 'إمساك', 'Constipation', 'امساك|براز صلب|constipation|constipated|hard stools'),
  symptom('burn', 'حموضة', 'Heartburn', 'حموضه|حرقان معده|حرقان صدر|حرقه معده|heartburn|acid reflux|acidity'),
  symptom(
    'urine',
    'حرقان البول',
    'Burning urine',
    'حرقان بول|حرقه بول|الم تبول|dysuria|burning urination|burning urine|painful urination',
  ),
  symptom('often', 'كثرة التبول', 'Passing urine often', 'كثره تبول|تبول متكرر|frequent urination|urinary frequency'),
  symptom('redEye', 'احمرار العين', 'Red eye', 'احمرار عين|عين حمرا|عين حمراء|red eye|red eyes|pink eye'),
  symptom(
    'stickyEye',
    'إفراز من العين',
    'Sticky eye',
    'افراز عين|افراز من عين|عماص|eye discharge|sticky eye|sticky eyes',
  ),
  symptom('itchyEye', 'حكة العين', 'Itchy eyes', 'حكه عين|هرش عين|itchy eyes|itchy eye'),
  symptom('rash', 'طفح جلدي', 'Rash', 'طفح|طفح جلدي|rash|skin eruption'),
  symptom('itch', 'هرش', 'Itching', 'هرش|حكه|itching|itchy|pruritus'),
  symptom('blisters', 'حبوب مائية', 'Blisters', 'حبوب مائيه|فقاعات|حويصلات|blisters|vesicles'),
  symptom(
    'handsFeet',
    'حبوب باليد والقدم',
    'Spots on hands and feet',
    'حبوب يد|حبوب قدم|طفح يد|spots on hands|rash on hands|hands and feet',
  ),
  symptom('mouth', 'قرح بالفم', 'Mouth sores', 'قرح فم|تقرحات فم|mouth sores|mouth ulcers|oral ulcers'),
  symptom('wheals', 'ارتكاريا', 'Raised itchy marks', 'ارتكاريا|شرى|hives|wheals|urticaria'),
  symptom('drySkin', 'جفاف الجلد', 'Dry skin', 'جفاف جلد|قشف|dry skin|scaly skin'),
  symptom('nappy', 'احمرار مكان الحفاض', 'Red nappy area', 'احمرار حفاض|التهاب حفاض|تسلخات|nappy rash|diaper rash'),
  symptom('back', 'ألم أسفل الظهر', 'Low back pain', 'الم ظهر|وجع ظهر|back pain|backache'),
  symptom('smell', 'فقدان الشم', 'Lost smell or taste', 'فقدان شم|فقدان تذوق|loss of smell|loss of taste|anosmia'),
  danger(
    'breath',
    'صعوبة التنفس',
    'Trouble breathing',
    'صعوبه تنفس|ضيق تنفس|نهجان|كرشه نفس|difficulty breathing|shortness of breath|short of breath|breathless|dyspnea|dyspnoea',
  ),
  danger('fit', 'تشنجات', 'A seizure', 'تشنج|تشنجات|seizure|convulsion|convulsions'),
  danger(
    'faint',
    'فقدان الوعي أو صعوبة الإيقاظ',
    'Fainted, or hard to wake',
    'اغماء|فقدان وعي|غيبوبه|صعوبه ايقاظ|fainted|unconscious|difficult to wake|loss of consciousness',
  ),
  danger('neck', 'تيبس الرقبة', 'Stiff neck', 'تيبس رقبه|تصلب رقبه|stiff neck|neck stiffness'),
  danger('chest', 'ألم الصدر', 'Chest pain', 'الم صدر|وجع صدر|chest pain'),
  danger(
    'blood',
    'دم في القيء أو البراز',
    'Blood in vomit or stool',
    'دم براز|براز مدمم|قيء دموي|قيء دم|اسهال مدمم|blood in stool|bloody stool|bloody diarrhoea|bloody diarrhea|vomiting blood|blood in vomit',
  ),
  danger(
    'fixedRash',
    'طفح لا يختفي بالضغط',
    'A rash that does not fade when pressed',
    'طفح لا يختفي|طفح لا يبهت|rash that does not fade|non blanching|petechiae',
  ),
  danger('dry', 'لا يتبول منذ 12 ساعة', 'No urine for 12 hours', 'لا يتبول|لم يتبول|no urine|not passing urine'),
  danger(
    'lips',
    'ازرقاق أو تورم الشفاه',
    'Blue or swollen lips',
    'ازرقاق|تورم شفاه|تورم لسان|blue lips|cyanosis|swollen lips|swollen tongue',
  ),
];

export interface Illness {
  /** The code of ICD-10, also how a diagnosis with a code finds its illness. */
  code: string;
  nameAr: string;
  nameEn: string;
  /** Other names that doctors write. */
  alike: string;
  /** How usual it is among minor illnesses: 3 is very usual. */
  usual: 1 | 2 | 3;
  /** Symptoms that most patients have, and those that some have. */
  most: string;
  some: string;
}

export const illnesses: Illness[] = [
  {
    code: 'J00',
    nameAr: 'نزلة برد',
    nameEn: 'Common cold',
    alike: 'برد|دور برد|زكام|cold|upper respiratory infection|urti',
    usual: 3,
    most: 'runny blocked sneeze',
    some: 'cough throat fever headache tired',
  },
  {
    code: 'J11',
    nameAr: 'إنفلونزا',
    nameEn: 'Influenza',
    alike: 'انفلونزا|flu',
    usual: 2,
    most: 'fever aches chills tired cough headache',
    some: 'throat runny blocked vomit sneeze',
  },
  {
    code: 'U07',
    nameAr: 'كوفيد-19',
    nameEn: 'COVID-19',
    alike: 'كورونا|كوفيد|covid|coronavirus',
    usual: 1,
    most: 'fever cough tired',
    some: 'smell aches headache throat runny diarrhoea',
  },
  {
    code: 'J03',
    nameAr: 'التهاب اللوزتين',
    nameEn: 'Tonsillitis',
    alike: 'التهاب لوز|التهاب الحلق|pharyngitis|strep throat',
    usual: 3,
    most: 'throat swallow tonsils fever',
    some: 'headache belly vomit tired',
  },
  {
    code: 'H66',
    nameAr: 'التهاب الأذن الوسطى',
    nameEn: 'Middle ear infection',
    alike: 'التهاب اذن|otitis media|ear infection|acute otitis media',
    usual: 3,
    most: 'ear fever',
    some: 'discharge runny blocked cough vomit',
  },
  {
    code: 'J01',
    nameAr: 'التهاب الجيوب الأنفية',
    nameEn: 'Sinusitis',
    alike: 'جيوب انفيه|sinus infection|acute sinusitis',
    usual: 2,
    most: 'face blocked headache',
    some: 'runny fever cough smell',
  },
  {
    code: 'J20',
    nameAr: 'التهاب الشعب الهوائية',
    nameEn: 'Bronchitis',
    alike: 'نزله شعبيه|التهاب شعبي|acute bronchitis',
    usual: 2,
    most: 'cough phlegm',
    some: 'fever tired throat aches runny',
  },
  {
    code: 'A09',
    nameAr: 'نزلة معوية',
    nameEn: 'Stomach bug',
    alike: 'التهاب معده وامعاء|gastroenteritis|stomach flu',
    usual: 3,
    most: 'diarrhoea vomit belly',
    some: 'nausea fever headache aches',
  },
  {
    code: 'K59',
    nameAr: 'إمساك',
    nameEn: 'Constipation',
    alike: 'functional constipation',
    usual: 2,
    most: 'constipation belly',
    some: 'nausea',
  },
  {
    code: 'K21',
    nameAr: 'ارتجاع وحموضة',
    nameEn: 'Acid reflux',
    alike: 'ارتجاع مريء|حموضه|gerd|gastritis|indigestion',
    usual: 2,
    most: 'burn',
    some: 'nausea belly vomit cough',
  },
  {
    code: 'N39',
    nameAr: 'التهاب مجرى البول',
    nameEn: 'Urinary infection',
    alike: 'التهاب بول|التهاب مسالك|uti|urinary tract infection|cystitis',
    usual: 2,
    most: 'urine often',
    some: 'fever belly back vomit',
  },
  {
    code: 'H10',
    nameAr: 'التهاب ملتحمة العين',
    nameEn: 'Conjunctivitis',
    alike: 'رمد|التهاب عين|pink eye',
    usual: 2,
    most: 'redEye stickyEye',
    some: 'itchyEye runny',
  },
  {
    code: 'J30',
    nameAr: 'حساسية الأنف',
    nameEn: 'Hay fever',
    alike: 'حساسيه انف|allergic rhinitis',
    usual: 2,
    most: 'sneeze runny itchyEye blocked',
    some: 'redEye cough headache',
  },
  {
    code: 'B01',
    nameAr: 'الجديري المائي',
    nameEn: 'Chickenpox',
    alike: 'جديري|جدري مائي|varicella',
    usual: 1,
    most: 'blisters itch rash fever',
    some: 'tired headache',
  },
  {
    code: 'B08',
    nameAr: 'مرض اليد والقدم والفم',
    nameEn: 'Hand, foot and mouth disease',
    alike: 'hand foot and mouth|hfmd',
    usual: 1,
    most: 'handsFeet mouth fever',
    some: 'blisters rash throat',
  },
  {
    code: 'L30',
    nameAr: 'إكزيما',
    nameEn: 'Eczema',
    alike: 'حساسيه جلديه|حساسيه جلد|dermatitis|atopic dermatitis',
    usual: 2,
    most: 'itch rash drySkin',
    some: '',
  },
  { code: 'L50', nameAr: 'ارتكاريا', nameEn: 'Hives', alike: 'urticaria', usual: 1, most: 'wheals itch', some: 'rash' },
  {
    code: 'L22',
    nameAr: 'التهاب الحفاض',
    nameEn: 'Nappy rash',
    alike: 'diaper rash|diaper dermatitis|تسلخات',
    usual: 1,
    most: 'nappy',
    some: 'rash',
  },
  {
    code: 'G43',
    nameAr: 'صداع نصفي',
    nameEn: 'Migraine',
    alike: 'شقيقه',
    usual: 1,
    most: 'halfHead headache light',
    some: 'nausea vomit',
  },
  {
    code: 'G44',
    nameAr: 'صداع توتري',
    nameEn: 'Tension headache',
    alike: 'tension type headache',
    usual: 2,
    most: 'headache',
    some: 'tired',
  },
  {
    code: 'M54',
    nameAr: 'ألم أسفل الظهر',
    nameEn: 'Low back strain',
    alike: 'الم ظهر|low back pain|lumbago|back pain',
    usual: 2,
    most: 'back',
    some: '',
  },
];
