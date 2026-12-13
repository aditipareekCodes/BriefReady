import { defineMessages } from '../core';

/** Project Insights (AI analysis) page. */
export default defineMessages(
  {
    scopeEssential: 'Essential',
    scopeImportant: 'Important',
    scopeNiceToHave: 'Nice to Have',
    scopeNeedsDiscussion: 'Needs Discussion',

    errTitleEmpty: 'Requirement title cannot be empty.',
    warnConfirmedNeedsQuote:
      'Confirmed requirements require a supporting quote. Auto-classified as Unclear.',
    errTitleAndExplanation: 'Please provide a title and explanation.',
    warnNoQuoteAddedUnclear: 'No quote provided — added as Unclear per evidence verification rule.',

    projectInsights: 'Project Insights',
    subtitle:
      'See confirmed requirements, missing information, unclear details, and conflicting statements before starting work.',
    requirementSources: 'Requirement Sources',
    questionsForClient: 'Questions for Client ({count})',
    designAlignment: 'Design Alignment',
    inviteClient: 'Invite Client to Clarify Requirements',
    addRequirement: 'Add Requirement',

    projectReadiness: 'Project Readiness',
    projectReadinessHelp:
      'Shows how much of your project is supported by clear client messages and answered questions.',
    contradictionsRisks: 'Contradictions & Risks',
    open: 'open',

    originalRequest: 'Original Unstructured Client Request',
    characterCount: '({count} characters)',

    addManuallyTitle: 'Add Requirement Manually',
    titlePlaceholder: 'Requirement title',
    categoryConfirmedSupported: 'Confirmed (Supported by Client Message)',
    categoryMissingInfo: 'Missing Information',
    impactHigh: 'High Impact',
    impactMedium: 'Medium Impact',
    impactLow: 'Low Impact',
    explanationPlaceholder: 'Detailed explanation of what needs to be built or clarified...',
    evidencePlaceholder: 'Exact supporting quote from client text (required if Confirmed)',
    saveRequirement: 'Save Requirement',

    tabAll: 'All Requirements ({count})',
    tabConfirmed: 'Confirmed ({count})',
    tabUnclear: 'Unclear ({count})',
    tabMissing: 'Missing ({count})',
    tabRisks: 'Contradictions & Risks ({count})',

    contradictionTitle: 'Contradiction Detective & Scope Risks',
    contradictionHint: 'Detects conflicting clauses inside the client request',
    noContradictions: 'No contradictions or scope conflicts detected in this client request.',
    riskResolved: 'Resolved',
    riskContradiction: 'Contradiction',
    riskScopeRisk: 'Scope Risk',
    riskDependency: 'Dependency',
    reopen: 'Reopen',
    markResolved: 'Mark Resolved',
    statementA: 'Statement A',
    statementB: 'Statement B (Conflict)',

    extractedRequirements: 'Extracted Requirements ({count})',
    emptyTitle: 'No requirements in this category',
    emptyDescription: 'Switch tabs above or add a requirement manually.',

    quoteLabel: 'Original Client Message Quote (Required to Mark Confirmed)',
    quotePlaceholder: 'Exact phrase from client request...',
    clientQuestionnaire: 'Client Questionnaire',
    originalMessage: 'Original Client Message:',
    noQuoteYet: 'No matching quote found in client messages yet — needs client confirmation.',
    deleteRequirement: 'Delete requirement',
  },
  {
    hi: {
      scopeEssential: 'अनिवार्य',
      scopeImportant: 'महत्वपूर्ण',
      scopeNiceToHave: 'हो तो अच्छा',
      scopeNeedsDiscussion: 'चर्चा ज़रूरी',

      errTitleEmpty: 'आवश्यकता का शीर्षक खाली नहीं हो सकता।',
      warnConfirmedNeedsQuote:
        'पुष्ट आवश्यकताओं के लिए समर्थन करने वाला उद्धरण ज़रूरी है। इसे अपने-आप "अस्पष्ट" श्रेणी में रखा गया।',
      errTitleAndExplanation: 'कृपया शीर्षक और विवरण दोनों दें।',
      warnNoQuoteAddedUnclear:
        'कोई उद्धरण नहीं दिया गया — साक्ष्य सत्यापन नियम के अनुसार इसे "अस्पष्ट" के रूप में जोड़ा गया।',

      projectInsights: 'प्रोजेक्ट इनसाइट्स',
      subtitle:
        'काम शुरू करने से पहले पुष्ट आवश्यकताएँ, छूटी हुई जानकारी, अस्पष्ट बातें और आपस में टकराते कथन देखें।',
      requirementSources: 'आवश्यकताओं के स्रोत',
      questionsForClient: 'क्लाइंट के लिए सवाल ({count})',
      designAlignment: 'डिज़ाइन तालमेल',
      inviteClient: 'आवश्यकताएँ स्पष्ट करने के लिए क्लाइंट को आमंत्रित करें',
      addRequirement: 'आवश्यकता जोड़ें',

      projectReadiness: 'प्रोजेक्ट की तैयारी',
      projectReadinessHelp:
        'दिखाता है कि आपके प्रोजेक्ट का कितना हिस्सा क्लाइंट के स्पष्ट संदेशों और जवाब मिले सवालों पर आधारित है।',
      contradictionsRisks: 'विरोधाभास और जोखिम',
      open: 'खुले',

      originalRequest: 'क्लाइंट का मूल (असंरचित) अनुरोध',
      characterCount: '({count} अक्षर)',

      addManuallyTitle: 'आवश्यकता मैन्युअल रूप से जोड़ें',
      titlePlaceholder: 'आवश्यकता का शीर्षक',
      categoryConfirmedSupported: 'पुष्ट (क्लाइंट संदेश से समर्थित)',
      categoryMissingInfo: 'छूटी हुई जानकारी',
      impactHigh: 'उच्च प्रभाव',
      impactMedium: 'मध्यम प्रभाव',
      impactLow: 'कम प्रभाव',
      explanationPlaceholder: 'क्या बनाना है या क्या स्पष्ट करना है, इसका विस्तृत विवरण...',
      evidencePlaceholder: 'क्लाइंट के टेक्स्ट से हूबहू समर्थक उद्धरण (पुष्ट के लिए आवश्यक)',
      saveRequirement: 'आवश्यकता सहेजें',

      tabAll: 'सभी आवश्यकताएँ ({count})',
      tabConfirmed: 'पुष्ट ({count})',
      tabUnclear: 'अस्पष्ट ({count})',
      tabMissing: 'अनुपस्थित ({count})',
      tabRisks: 'विरोधाभास और जोखिम ({count})',

      contradictionTitle: 'विरोधाभास जाँच और स्कोप जोखिम',
      contradictionHint: 'क्लाइंट के अनुरोध में आपस में टकराती बातों का पता लगाता है',
      noContradictions: 'इस क्लाइंट अनुरोध में कोई विरोधाभास या स्कोप टकराव नहीं मिला।',
      riskResolved: 'सुलझाया गया',
      riskContradiction: 'विरोधाभास',
      riskScopeRisk: 'स्कोप जोखिम',
      riskDependency: 'निर्भरता',
      reopen: 'फिर से खोलें',
      markResolved: 'सुलझा हुआ चिह्नित करें',
      statementA: 'कथन A',
      statementB: 'कथन B (टकराव)',

      extractedRequirements: 'निकाली गई आवश्यकताएँ ({count})',
      emptyTitle: 'इस श्रेणी में कोई आवश्यकता नहीं है',
      emptyDescription: 'ऊपर दूसरा टैब चुनें या मैन्युअल रूप से आवश्यकता जोड़ें।',

      quoteLabel: 'क्लाइंट के मूल संदेश का उद्धरण (पुष्ट चिह्नित करने के लिए आवश्यक)',
      quotePlaceholder: 'क्लाइंट अनुरोध से हूबहू वाक्यांश...',
      clientQuestionnaire: 'क्लाइंट प्रश्नावली',
      originalMessage: 'क्लाइंट का मूल संदेश:',
      noQuoteYet: 'क्लाइंट के संदेशों में अभी तक कोई मेल खाता उद्धरण नहीं मिला — क्लाइंट से पुष्टि ज़रूरी है।',
      deleteRequirement: 'आवश्यकता हटाएँ',
    },
    mr: {
      scopeEssential: 'अत्यावश्यक',
      scopeImportant: 'महत्त्वाचे',
      scopeNiceToHave: 'असल्यास उत्तम',
      scopeNeedsDiscussion: 'चर्चा आवश्यक',

      errTitleEmpty: 'आवश्यकतेचे शीर्षक रिकामे असू शकत नाही.',
      warnConfirmedNeedsQuote:
        'निश्चित आवश्यकतांसाठी आधार देणारे अवतरण आवश्यक आहे. ती आपोआप "अस्पष्ट" म्हणून वर्गीकृत केली.',
      errTitleAndExplanation: 'कृपया शीर्षक आणि स्पष्टीकरण दोन्ही द्या.',
      warnNoQuoteAddedUnclear:
        'कोणतेही अवतरण दिले नाही — पुरावा पडताळणी नियमानुसार "अस्पष्ट" म्हणून जोडली.',

      projectInsights: 'प्रकल्प इनसाइट्स',
      subtitle:
        'काम सुरू करण्यापूर्वी निश्चित आवश्यकता, राहिलेली माहिती, अस्पष्ट तपशील आणि परस्परविरोधी विधाने पहा.',
      requirementSources: 'आवश्यकतांचे स्रोत',
      questionsForClient: 'क्लायंटसाठी प्रश्न ({count})',
      designAlignment: 'डिझाइन सुसंगती',
      inviteClient: 'आवश्यकता स्पष्ट करण्यासाठी क्लायंटला आमंत्रित करा',
      addRequirement: 'आवश्यकता जोडा',

      projectReadiness: 'प्रकल्पाची तयारी',
      projectReadinessHelp:
        'तुमच्या प्रकल्पाचा किती भाग क्लायंटच्या स्पष्ट संदेशांवर आणि उत्तर मिळालेल्या प्रश्नांवर आधारित आहे ते दाखवते.',
      contradictionsRisks: 'विरोधाभास आणि जोखीम',
      open: 'खुले',

      originalRequest: 'क्लायंटची मूळ (असंरचित) विनंती',
      characterCount: '({count} अक्षरे)',

      addManuallyTitle: 'आवश्यकता मॅन्युअली जोडा',
      titlePlaceholder: 'आवश्यकतेचे शीर्षक',
      categoryConfirmedSupported: 'निश्चित (क्लायंटच्या संदेशाचा आधार)',
      categoryMissingInfo: 'राहिलेली माहिती',
      impactHigh: 'उच्च परिणाम',
      impactMedium: 'मध्यम परिणाम',
      impactLow: 'कमी परिणाम',
      explanationPlaceholder: 'काय तयार करायचे आहे किंवा काय स्पष्ट करायचे आहे याचे सविस्तर स्पष्टीकरण...',
      evidencePlaceholder: 'क्लायंटच्या मजकुरातील नेमके आधार देणारे अवतरण (निश्चितसाठी आवश्यक)',
      saveRequirement: 'आवश्यकता जतन करा',

      tabAll: 'सर्व आवश्यकता ({count})',
      tabConfirmed: 'निश्चित ({count})',
      tabUnclear: 'अस्पष्ट ({count})',
      tabMissing: 'गहाळ ({count})',
      tabRisks: 'विरोधाभास आणि जोखीम ({count})',

      contradictionTitle: 'विरोधाभास शोध आणि स्कोप जोखीम',
      contradictionHint: 'क्लायंटच्या विनंतीतील परस्परविरोधी मुद्दे शोधते',
      noContradictions: 'या क्लायंट विनंतीत कोणताही विरोधाभास किंवा स्कोप संघर्ष आढळला नाही.',
      riskResolved: 'सोडवले',
      riskContradiction: 'विरोधाभास',
      riskScopeRisk: 'स्कोप जोखीम',
      riskDependency: 'अवलंबित्व',
      reopen: 'पुन्हा उघडा',
      markResolved: 'सोडवले म्हणून चिन्हांकित करा',
      statementA: 'विधान A',
      statementB: 'विधान B (संघर्ष)',

      extractedRequirements: 'काढलेल्या आवश्यकता ({count})',
      emptyTitle: 'या श्रेणीत कोणतीही आवश्यकता नाही',
      emptyDescription: 'वरील दुसरा टॅब निवडा किंवा मॅन्युअली आवश्यकता जोडा.',

      quoteLabel: 'क्लायंटच्या मूळ संदेशातील अवतरण (निश्चित म्हणून चिन्हांकित करण्यासाठी आवश्यक)',
      quotePlaceholder: 'क्लायंटच्या विनंतीतील नेमका वाक्यांश...',
      clientQuestionnaire: 'क्लायंट प्रश्नावली',
      originalMessage: 'क्लायंटचा मूळ संदेश:',
      noQuoteYet: 'क्लायंटच्या संदेशांमध्ये अजून जुळणारे अवतरण सापडले नाही — क्लायंटकडून पुष्टी आवश्यक.',
      deleteRequirement: 'आवश्यकता हटवा',
    },
  }
);
