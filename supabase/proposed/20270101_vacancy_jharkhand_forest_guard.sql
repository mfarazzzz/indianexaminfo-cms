-- 20270101_vacancy_jharkhand_forest_guard.sql
-- VACANCY CONTENT UPDATE — jharkhand-forest-guard-2026 (sarkari_naukri, ONE row, data only)
-- Status: DRAFT — NOT approved, NOT applied. Per docs/PROJECT_CONTEXT.md §C rule 3 this
-- runs ONLY after the owner's exact publish words are recorded in the migration header.
--
-- WHAT IT CHANGES: title/title_hindi, organization(+hindi), department, state
-- (all-india -> jharkhand, so the row appears on the Jharkhand state page), eligibility,
-- age_limit, pay_scale, description (the full Hindi guide), tags, search_keywords,
-- seo_title, seo_description.
-- WHAT IT NEVER TOUCHES: any *_date column, application_url, official_notification_url,
-- verified_at, vacancy_count, workflow_status, recruitment_type, slug. The row therefore
-- keeps rendering "Dates Awaited" + the unverified notice, and JobPosting JSON-LD stays
-- absent until the notification is actually out (lib/seo/structured-data.ts gates on
-- verified_at + dates + official link).
--
-- SOURCE OF TRUTH: docs/content-drafts/jharkhand-forest-guard-2026/ (details-body.html
-- + fields.json). Regenerate this file with: node qa/jharkhand-forest-guard/make-proposal.mjs
-- Pre-publish validator must be green first: node qa/jharkhand-forest-guard/check.mjs

-- ONE TABLE, ONE ROW, data only — no DDL, no other table touched. Idempotent in effect
-- (re-running writes the same values), atomic by construction (the DO block rolls back
-- entirely if any guard fires).
-- ------------------------------------------------------------- PRE-FLIGHT (read only)
--   select count(*) from public.sarkari_naukri;                                   -- 361
--   select count(*) from public.sarkari_naukri where slug = 'jharkhand-forest-guard-2026';            -- 1
--   select title, state, organization, verified_at, notification_date,
--          application_url, length(coalesce(description,'')) as desc_len
--     from public.sarkari_naukri where slug = 'jharkhand-forest-guard-2026';                          -- verified_at NULL, dates NULL
--   select count(*) from public.sarkari_naukri where workflow_status = 'published'; -- 361

DO $$
DECLARE
  n_before      bigint;
  n_total       bigint;
  n_target      bigint;
  n_updated     integer;
  n_still_clean bigint;
BEGIN
  SELECT count(*) INTO n_before FROM public.sarkari_naukri;
  SELECT count(*) INTO n_target  FROM public.sarkari_naukri WHERE slug = 'jharkhand-forest-guard-2026';
  IF n_target <> 1 THEN
    RAISE EXCEPTION 'target row missing or duplicated: slug %  rows %', 'jharkhand-forest-guard-2026', n_target;
  END IF;

  UPDATE public.sarkari_naukri SET
    title = 'Jharkhand Forest Guard (Vanrakshi) Bharti 2026-27 — 1,600+ Posts',
    title_hindi = 'झारखंड वनरक्षी (Forest Guard) भर्ती 2026-27: आवेदन प्रक्रिया, परीक्षा पैटर्न, सिलेबस व तैयारी गाइड',
    organization = 'JSSC (Jharkhand Staff Selection Commission)',
    organization_hindi = 'झारखंड कर्मचारी चयन आयोग (JSSC)',
    department = 'Jharkhand Forest Department',
    state = 'jharkhand',
    eligibility = '10th/12th pass (post-wise, as per notification); Jharkhand domicile; must clear the 25 km (male) / 14 km (female) walking test',
    age_limit = 'As per the 2026-27 notification (previous cycle: 18-26 years with category relaxation)',
    pay_scale = '₹21,700-₹69,100/month (Level 3 in the previous cycle - confirm in the official notification)',
    description = '<div class="quick-answer-box"><strong>एक नजर में:</strong> झारखंड कर्मचारी चयन आयोग (JSSC) और झारखंड वन विभाग द्वारा <strong>वनरक्षी (Forest Guard) भर्ती 2026–27</strong> की अधिसूचना जल्द जारी होने की उम्मीद है, जिसमें <strong>1,600+ पद (अनुमानित)</strong> होने की चर्चा है। आवेदन आधिकारिक पोर्टल <a href="https://jssc.jharkhand.gov.in" target="_blank" rel="noopener noreferrer">jssc.jharkhand.gov.in</a> पर ऑनलाइन होगा। चयन का आधार = लिखित परीक्षा + पैदल चाल परीक्षण (पुरुष 25 किमी / महिला 14 किमी, 4 घंटे में) + दस्तावेज सत्यापन + मेडिकल टेस्ट।</div>

<h2 id="overview">झारखंड वनरक्षी भर्ती 2026-27 — एक नजर में (Overview)</h2>
<p>झारखंड में सरकारी नौकरी और फील्ड बेस्ड जॉब की तैयारी करने वाले अभ्यर्थियों के लिए झारखंड वनरक्षी (Vanrakshi / Forest Guard) भर्ती 2026–27 एक बड़ा अवसर है। झारखंड कर्मचारी चयन आयोग (JSSC) के माध्यम से निकलने वाली यह भर्ती राज्य के वन विभाग के विभिन्न डिवीजनों में वनरक्षी के पदों पर सीधी भर्ती करेगी। नीचे आवेदन की स्टेप-बाय-स्टेप प्रक्रिया, परीक्षा पैटर्न, सिलेबस, पैदल चाल (Walking Test) और तैयारी की पूरी रणनीति दी गई है।</p>
<table>
<thead><tr><th scope="col">विवर</th><th scope="col">विवरण</th></tr></thead>
<tbody>
<tr><th scope="row">भर्ती / पद</th><td>वनरक्षी (Forest Guard) भर्ती 2026–27</td></tr>
<tr><th scope="row">चयन आयोग</th><td>झारखंड कर्मचारी चयन आयोग (JSSC)</td></tr>
<tr><th scope="row">विभाग</th><td>झारखंड वन विभाग (Jharkhand Forest Department)</td></tr>
<tr><th scope="row">कुल पद</th><td>1,600+ (अनुमानित — आधिकारिक अधिसूचना में स्पष्ट होंगे)</td></tr>
<tr><th scope="row">आवेदन माध्यम</th><td>ऑनलाइन (आधिकारिक JSSC पोर्टल)</td></tr>
<tr><th scope="row">चयन प्रक्रिया</th><td>लिखित परीक्षा → पैदल चाल परीक्षण (PMT/PET) → दस्तावेज सत्यापन → मेडिकल</td></tr>
<tr><th scope="row">आधिकारिक वेबसाइट</th><td>jssc.jharkhand.gov.in</td></tr>
<tr><th scope="row">नौकरी का प्रकार</th><td>सरकारी / फील्ड ड्यूटी (Forest Protected Areas)</td></tr>
</tbody>
</table>
<p><strong>नोट:</strong> ऊपर दी गई संख्याएँ और तिथियाँ अधिसूचना जारी होने से पहले अनुमानित हैं। आवेदन, फीस या वैकेंसी का अंतिम आंकड़ा केवल आधिकारिक PDF अधिसूचना से ही मानें।</p>

<h2 id="apply-process">1. ऑनलाइन आवेदन प्रक्रिया (Step-by-Step Application Process)</h2>
<p>जैसे ही आधिकारिक पोर्टल पर ऑनलाइन आवेदन लिंक सक्रिय होगा, अभ्यर्थी नीचे दिए गए चरणों का पालन करके आवेदन कर सकेंगे:</p>
<ol>
<li><strong>आधिकारिक वेबसाइट पर जाएं:</strong> सबसे पहले JSSC की आधिकारिक वेबसाइट <a href="https://jssc.jharkhand.gov.in" target="_blank" rel="noopener noreferrer">jssc.jharkhand.gov.in</a> पर विजिट करें।</li>
<li><strong>नोटिफिकेशन पढ़ें:</strong> होमपेज पर "Jharkhand Forest Guard (Vanrakshi) Recruitment 2026-27" के लिंक पर क्लिक कर आधिकारिक PDF डाउनलोड करें और पात्रता (योग्यता, उम्र सीमा आदि) जांच लें।</li>
<li><strong>नया रजिस्ट्रेशन (Registration):</strong> "Apply Online" पर क्लिक करें और अपना नाम, जन्मतिथि, सक्रिय मोबाइल नंबर व ईमेल आईडी दर्ज कर रजिस्ट्रेशन पूरा करें।</li>
<li><strong>आवेदन फॉर्म भरें:</strong> प्राप्त रजिस्ट्रेशन नंबर और पासवर्ड से लॉगिन करें। शैक्षणिक योग्यता, श्रेणी (Category), पता और अन्य व्यक्तिगत विवरण सावधानीपूर्वक भरें।</li>
<li><strong>दस्तावेज अपलोड करें:</strong> निर्धारित साइज और फॉर्मेट में पासपोर्ट साइज फोटो और हस्ताक्षर स्कैन कर अपलोड करें।</li>
<li><strong>आवेदन शुल्क भुगतान:</strong> अपनी श्रेणी के अनुसार ऑनलाइन माध्यम (Debit/Credit Card, UPI, Net Banking) से आवेदन शुल्क जमा करें।</li>
<li><strong>फाइनल सबमिट और प्रिंटआउट:</strong> सभी जानकारियों को दोबारा जांचने के बाद फॉर्म Final Submit करें और रसीद (Confirmation Page) का प्रिंटआउट सुरक्षित रख लें।</li>
</ol>
<h3 id="documents">आवेदन के समय तैयार रखें ये जरूरी दस्तावेज</h3>
<ul>
<li>10वीं और 12वीं (या समकक्ष) की मार्कशीट व पासिंग सर्टिफिकेट</li>
<li>आधार कार्ड या कोई अन्य वैध फोटो पहचान पत्र</li>
<li>जाति प्रमाण पत्र (यदि आरक्षण का लाभ ले रहे हैं)</li>
<li>स्थानीय निवासी / आवासीय प्रमाण पत्र (Domicile Certificate)</li>
<li>हाल ही में खींचा गया पासपोर्ट साइज रंगीन फोटो और स्कैन किए गए हस्ताक्षर</li>
</ul>
<p><strong>सुझाव:</strong> फोटो व हस्ताक्षर एक ही बार में सही साइज में स्कैन कर अलग फोल्डर में रख लें। अधिसूचना आने के बाद पोर्टल पर अपलोड लिमिट (KB) अक्सर बदली जाती है — अंतिम साइज उसी समय PDF से जांचें।</p>

<h2 id="exam-pattern">2. परीक्षा की विस्तृत जानकारी और पैटर्न (Exam Info)</h2>
<p>झारखंड वनरक्षी भर्ती में चयन मुख्य रूप से लिखित परीक्षा, शारीरिक माप एवं पैदल चाल परीक्षण (PMT/PET), दस्तावेज सत्यापन और मेडिकल परीक्षा के आधार पर होता है।</p>
<h3 id="selection-stages">चयन प्रक्रिया के चरण</h3>
<ul>
<li><strong>लिखित परीक्षा (Written Exam):</strong> वन विभाग की भर्ती में सबसे बड़ा फिल्टर — यहीं से अभ्यर्थी अगले चरण तक पहुँचते हैं।</li>
<li><strong>शारीरिक माप एवं पैदल चाल परीक्षण (PMT/PET):</strong> क्वालिफाइंग — अंक मेरिट में नहीं जुड़ते, लेकिन असफल होने पर उम्मीदवारी समाप्त।</li>
<li><strong>दस्तावेज सत्यापन (DV):</strong> शैक्षणिक, डोमिसाइल व जाति प्रमाण पत्र का मूल रिकॉर्ड मिलान।</li>
<li><strong>मेडिकल परीक्षा:</strong> वन विभाग की फील्ड ड्यूटी के लिए निर्धारित दृष्टि व शारीरिक मानक।</li>
</ul>
<h3 id="written-subjects">लिखित परीक्षा के मुख्य विषय (Syllabus)</h3>
<table>
<thead><tr><th scope="col">विषय</th><th scope="col">किस टॉपिक पर सबसे अधिक जोर</th></tr></thead>
<tbody>
<tr><th scope="row">सामान्य ज्ञान एवं झारखंड GK</th><td>राज्य का इतिहास, भूगोल, वन क्षेत्र, वन्यजीव अभयारण्य, जनजातीय संस्कृति, अर्थव्यवस्था, सरकारी योजनाएं, करेंट अफेयर्स</td></tr>
<tr><th scope="row">सामान्य विज्ञान एवं पर्यावरण</th><td>10वीं–12वीं स्तर की भौतिकी, रसायन, जीव विज्ञान; पारिस्थितिकी (Ecology), जलवायु परिवर्तन, प्रदूषण, वन एवं वन्यजीव संरक्षण अधिनियम</td></tr>
<tr><th scope="row">गणित (Mathematics)</th><td>प्रतिशत, अनुपात व समानुपात, औसत, लाभ-हानि, क्षेत्रमिति (Mensuration), साधारण ब्याज</td></tr>
<tr><th scope="row">तर्कशक्ति (Reasoning)</th><td>संख्या/अक्षर श्रृंखला, सादृश्यता, कोडिंग-डिकोडिंग, दिशा ज्ञान, रक्त संबंध</td></tr>
<tr><th scope="row">भाषा ज्ञान</th><td>हिन्दी / अंग्रेज़ी / क्षेत्रीय भाषा — व्याकरण, शब्दावली, पर्यायवाची-विलोम, मुहावरे-लोकोक्तियां, अपठित गद्यांश</td></tr>
</tbody>
</table>
<p>विषयवार प्रश्न संख्या और नेगेटिव मार्किंग का प्रावधान अधिसूचना में स्पष्ट होता है, इसलिए पेपर देखने से पहले आधिकारिक PDF का "Syllabus &amp; Scheme" सेक्शन जरूर पढ़ें।</p>
<h3 id="physical-test">शारीरिक परीक्षण — पैदल चाल (Physical Endurance Test)</h3>
<p>लिखित परीक्षा में सफल होने वाले अभ्यर्थियों को पैदल चाल (Walking Test) पास करना अनिवार्य होता है:</p>
<table>
<thead><tr><th scope="col">श्रेणी</th><th scope="col">दूरी</th><th scope="col">समय</th></tr></thead>
<tbody>
<tr><th scope="row">पुरुष अभ्यर्थी</th><td>25 किलोमीटर</td><td>4 घंटे</td></tr>
<tr><th scope="row">महिला अभ्यर्थी</th><td>14 किलोमीटर</td><td>4 घंटे</td></tr>
</tbody>
</table>
<p>यह टेस्ट क्वालिफाइंग होता है — लिखित परीक्षा में अधिक अंक आने पर भी पैदल चाल में असफल अभ्यर्थी चयन सूची से बाहर हो जाता है।</p>

<h2 id="preparation-guide">3. परीक्षा की तैयारी की संपूर्ण गाइड (Exam Preparation Guide)</h2>
<p>वनरक्षी परीक्षा में सिर्फ किताबी ज्ञान काफी नहीं है; इसमें लिखित परीक्षा और फिजिकल स्टैमिना का सही संतुलन बनाना जरूरी है।</p>
<h3 id="written-strategy">लिखित परीक्षा की रणनीति</h3>
<ul>
<li><strong>झारखंड GK पर विशेष ध्यान:</strong> राज्य के वन, राष्ट्रीय उद्यान और अभयारण्य (बेतला, पलामू, दलमा आदि) व आदिवासी जीवन से जुड़े प्रश्न बार-बार आते हैं — इन्हें रोजाना रिवीजन करें।</li>
<li><strong>पिछले वर्षों के प्रश्न पत्र (PYQs):</strong> तैयारी शुरू करने से पहले पिछले वर्षों के वनरक्षी प्रश्न पत्र हल करें। इससे प्रश्नों के स्तर और महत्वपूर्ण टॉपिक्स का सही अंदाजा मिलता है।</li>
<li><strong>स्कोरिंग विषय मजबूत करें:</strong> हिन्दी व्याकरण और बेसिक गणित (10वीं स्तर) सबसे अधिक स्कोरिंग होते हैं। नियमित अभ्यास से कट-ऑफ से ऊपर सुरक्षित स्कोर बनाना आसान होता है।</li>
<li><strong>मॉक टेस्ट और समय प्रबंधन:</strong> सप्ताह में कम से कम 1–2 फुल-लेंथ मॉक टेस्ट दें और गलत हुए प्रश्नों का विश्लेषण कर कमजोर टॉपिक्स दोबारा पढ़ें।</li>
</ul>
<h3 id="physical-preparation">फिजिकल (25 किमी / 14 किमी पैदल चाल) की तैयारी कैसे करें?</h3>
<p>पिछली भर्तियों में कई अच्छे अंक लाने वाले अभ्यर्थी भी फिजिकल में असफल हो जाते हैं, क्योंकि वे लिखित परीक्षा के रिजल्ट के बाद दौड़-चल शुरू करते हैं। तैयारी पहले से शुरू करें:</p>
<ul>
<li><strong>शुरुआत अभी से करें:</strong> रोजाना सुबह कम से कम 4–5 किलोमीटर तेज चलने (Brisk Walking) या हल्की जॉगिंग की आदत डालें।</li>
<li><strong>सप्ताह में एक लॉन्ग वॉक:</strong> रविवार को धीरे-धीरे दूरी बढ़ाकर 10–15 किमी पैदल चलने का अभ्यास करें, ताकि शरीर को 4 घंटे लगातार चलने की आदत पड़े।</li>
<li><strong>सही डाइट और जूते:</strong> पैरों में छाले या चोट से बचने के लिए अच्छी ग्रिप वाले रनिंग शूज पहनें और पर्याप्त पानी, चना, गुड़ व प्रोटीन युक्त आहार लें।</li>
</ul>
<p><strong>संतुलित रणनीति:</strong> लिखित परीक्षा का सिलेबस और फिजिकल शेड्यूल एक साथ चलाएं — हफ्ते में 5 दिन पढ़ाई + 1 दिन लॉन्ग वॉक + 1 दिन रिवीजन/मॉक, यही संतुलन सबसे ज्यादा अभ्यर्थियों को चयन दिलाता है।</p>

<h2 id="important-dates">महत्वपूर्ण तिथियां (Important Dates — अपडेट expected)</h2>
<table>
<thead><tr><th scope="col">घटना</th><th scope="col">तिथि</th></tr></thead>
<tbody>
<tr><th scope="row">अधिसूचना जारी होना</th><td>जारी नहीं हुआ — JSSC पोर्टल पर नजर रखें</td></tr>
<tr><th scope="row">आवेदन शुरू</th><td>अधिसूचना के बाद घोषित होगा</td></tr>
<tr><th scope="row">आवेदन अंतिम तिथि</td><td>अधिसूचना के बाद घोषित होगा</td></tr>
<tr><th scope="row">प्रवेश पत्र (Admit Card)</td><td>जारी नहीं हुआ</td></tr>
<tr><th scope="row">लिखित परीक्षा</th><td>जारी नहीं हुआ</td></tr>
<tr><th scope="row">पैदल चाल परीक्षण (PET)</th><td>लिखित परिणाम के बाद</td></tr>
<tr><th scope="row">मेरिट लिस्ट</th><td>जारी नहीं हुआ</td></tr>
</tbody>
</table>
<p>इस पेज पर हर सत्यापित अपडेट जोड़ा जाएगा — अधिसूचना, आवेदन लिंक, एडमिट कार्ड और परिणाम की जानकारी इसी URL पर मिलेगी।</p>

<h2 id="important-links">जरूरी लिंक (Official Links)</h2>
<ul>
<li><strong>आधिकारिक पोर्टल (JSSC):</strong> <a href="https://jssc.jharkhand.gov.in" target="_blank" rel="noopener noreferrer">jssc.jharkhand.gov.in</a> — नोटिफिकेशन, आवेदन, एडमिट कार्ड और परिणाम यही से</li>
<li><strong>आवेदन लिंक (Apply Online):</strong> अधिसूचना जारी होने के बाद पोर्टल पर सक्रिय होगा</li>
<li><strong>झारखंड की अन्य सरकारी नौकरियां:</strong> <a href="/sarkari-naukri/state/jharkhand">Jobs in Jharkhand</a></li>
<li><strong>वन विभाग की भर्तियां:</strong> <a href="/sarkari-naukri/forest">Forest Department Jobs</a></li>
</ul>

<h2 id="faq">अक्सर पूछे जाने वाले सवाल (FAQ)</h2>
<h3 id="faq-1">झारखंड वनरक्षी भर्ती 2026-27 में कितने पद हैं?</h3>
<p>अधिसूचना जारी नहीं हुई है। वर्तमान जानकारी के अनुसार 1,600 से अधिक पदों (अनुमानित) के लिए भर्ती निकलने की उम्मीद है। अंतिम संख्या केवल आधिकारिक PDF अधिसूचना में मिलेगी।</p>
<h3 id="faq-2">वनरक्षी भर्ती का आवेदन कहाँ और कैसे होगा?</h3>
<p>आवेदन झारखंड कर्मचारी चयन आयोग के आधिकारिक पोर्टल jssc.jharkhand.gov.in पर ऑनलाइन होगा — रजिस्ट्रेशन, फॉर्म, दस्तावेज अपलोड, शुल्क भुगतान और फाइनल सबमिट के चरण पूरे करने होंगे।</p>
<h3 id="faq-3">पैदल चाल परीक्षण में कितनी दूरी तय करनी होती है?</h3>
<p>पुरुष अभ्यर्थियों को 4 घंटे में 25 किलोमीटर और महिला अभ्यर्थियों को 4 घंटे में 14 किलोमीटर पैदल चलना होता है। यह टेस्ट क्वालिफाइंग है।</p>
<h3 id="faq-4">लिखित परीक्षा में कौन-कौन से विषय पूछे जाते हैं?</h3>
<p>सामान्य ज्ञान व झारखंड GK, सामान्य विज्ञान व पर्यावरण, गणित, तर्कशक्ति और भाषा ज्ञान (हिन्दी/अंग्रेज़ी/क्षेत्रीय भाषा)। वन, वन्यजीव संरक्षण और पर्यावरण अधिनियम से जुड़े प्रश्न विशेष रूप से महत्वपूर्ण होते हैं।</p>
<h3 id="faq-5">झारखंड वनरक्षी भर्ती के लिए कौन पात्र है?</h3>
<p>आवेदन के लिए आमतौर पर 10वीं/12वीं (या समकक्ष) योग्यता और झारखंड का निवासी प्रमाण पत्र मांगा जाता है; आयु सीमा व शैक्षिक मानक हर चक्र में अधिसूचना में तय होते हैं, इसलिए PDF जारी होने के बाद वही अंतिम माना जाएगा।</p>
<h3 id="faq-6">फिजिकल की तैयारी कब से शुरू करें?</h3>
<p>लिखित परीक्षा के रिजल्ट का इंतजार किए बिना, आज से। रोजाना 4–5 किमी ब्रिस्क वॉक और हफ्ते में एक बार 10–15 किमी लॉन्ग वॉक सबसे कारगर तरीका है, क्योंकि स्टैमिना बनने में महीने लगते हैं।</p>

<h2 id="aur-padhein">यह भी पढ़ें</h2>
<p>राज्य के अनुसार पूरी भर्ती सूची के लिए <a href="/sarkari-naukri/state/jharkhand">झारखंड सरकारी नौकरी</a>, वन विभाग की अन्य भर्तियों के लिए <a href="/sarkari-naukri/forest">Forest Department Jobs</a> और सभी नवीनतम सरकारी अलर्ट के लिए <a href="/sarkari-naukri">Sarkari Naukri होमपेज</a> देखें।</p>

<h2 id="disclaimer">अस्वीकरण (Disclaimer)</h2>
<p>यह पेज IndianExamInfo का संपादकीय गाइड है और सरकारी वेबसाइट नहीं है। यहाँ दी गई जानकारी सार्वजनिक रूप से उपलब्ध सूचनाओं व अपेक्षित भर्ती पैटर्न पर आधारित है; पद संख्या, फीस, आयु सीमा और तिथियाँ अधिसूचना जारी होने पर बदल सकती हैं। आवेदन, शुल्क भुगतान या किसी आधिकारिक दावे के लिए केवल <a href="https://jssc.jharkhand.gov.in" target="_blank" rel="noopener noreferrer">JSSC की आधिकारिक वेबसाइट</a> और वन विभाग की अधिसूचना मानें।</p>',
    tags = array['jharkhand-forest-guard', 'vanrakshi-bharti', 'jssc', 'jharkhand-sarkari-naukri', 'forest-guard-2026-27', 'walking-test', 'jharkhand-forest-department', 'govt-jobs-jharkhand']::text[],
    search_keywords = array['jharkhand forest guard bharti 2026', 'jharkhand forest guard 2026-27', 'jharkhand vanrakshi bharti', 'jssc forest guard recruitment', 'jharkhand forest guard syllabus', 'jharkhand forest guard exam pattern', 'jharkhand forest guard walking test 25 km', 'jharkhand forest guard eligibility', 'झारखंड वनरक्षी भर्ती 2026', 'वनरक्षी भर्ती 2026-27']::text[],
    seo_title = 'Jharkhand Forest Guard Bharti 2026-27 — Apply Online & Pattern',
    seo_description = 'झारखंड वनरक्षी (Forest Guard) भर्ती 2026-27: JSSC से 1,600+ पद अपेक्षित। ऑनलाइन आवेदन के स्टेप, परीक्षा पैटर्न, सिलेबस, 25 किमी/14 किमी पैदल चाल व तैयारी की पूरी गाइड।'
  WHERE slug = 'jharkhand-forest-guard-2026';
  GET DIAGNOSTICS n_updated = ROW_COUNT;

  SELECT count(*) INTO n_total FROM public.sarkari_naukri;
  -- The row must exist exactly once and be the published vacancy we think it is.
  IF n_target <> 1 THEN
    RAISE EXCEPTION 'target row missing or duplicated: slug %  rows %', 'jharkhand-forest-guard-2026', n_target;
  END IF;
  IF n_updated <> 1 THEN
    RAISE EXCEPTION 'expected to update exactly 1 row, updated %', n_updated;
  END IF;
  IF n_total <> n_before THEN
    RAISE EXCEPTION 'row count changed (% -> %) — this must be an UPDATE, never an INSERT', n_before, n_total;
  END IF;
  -- Guard the columns this migration is forbidden to move.
  SELECT count(*) INTO n_still_clean FROM public.sarkari_naukri
   WHERE slug = 'jharkhand-forest-guard-2026'
     AND verified_at IS NULL
     AND notification_date IS NULL
     AND application_start_date IS NULL
     AND application_end_date IS NULL
     AND application_url IS NULL
     AND official_notification_url IS NULL
     AND workflow_status = 'published';
  IF n_still_clean <> 1 THEN
    RAISE EXCEPTION 'forbidden column moved on % — aborting', 'jharkhand-forest-guard-2026';
  END IF;

  RAISE NOTICE 'jharkhand-forest-guard-2026 content updated: rows=%  table_total=%', n_updated, n_total;
END $$;

-- ----------------------------------------------------------------------- READ-BACK
SELECT slug, title, title_hindi, organization, state, category,
       length(description) AS description_len,
       array_length(tags, 1) AS tags, array_length(search_keywords, 1) AS keywords,
       seo_title, length(seo_description) AS seo_description_len,
       workflow_status, verified_at, notification_date, application_url, updated_at
  FROM public.sarkari_naukri WHERE slug = 'jharkhand-forest-guard-2026';

-- Row count must be unchanged (361) and nothing may have become verified:
SELECT count(*)::bigint AS total_rows FROM public.sarkari_naukri;
SELECT count(*)::bigint AS verified_rows FROM public.sarkari_naukri WHERE verified_at IS NOT NULL;
