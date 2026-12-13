import { defineMessages } from '../core';

/** Project Readiness (health check) page. */
export default defineMessages(
  {
    title: 'Project Readiness',
    subtitle: 'Pre-project check across completeness, clarity, open decisions, and source coverage for',
    viewFinalBrief: 'View Final Project Brief',
    preBuildGate: 'Pre-Build Gate',
    compositeHealth: 'Composite Health',

    // Dimensions
    completenessTitle: '1. Scope Completeness',
    completenessOk: '{confirmed} confirmed requirements and {criteria} acceptance criteria documented.',
    completenessMissing: '{count} missing prerequisite(s) detected that must be clarified before engineering kickoff.',
    completenessAction: 'Review Missing Items',
    clarityTitle: '2. Requirement Clarity & Contradictions',
    clarityOk: 'No ambiguous clauses or contradictory statements remain unresolved.',
    clarityIssues: '{unclear} unclear requirement(s) and {risks} open contradiction/risk(s).',
    clarityAction: 'Inspect Contradictions',
    decisionsTitle: '3. Decision Resolution',
    decisionsOk: 'All architecture and scope decisions have confirmed resolutions.',
    decisionsOpen: '{count} open decision(s) ({highImpact} high impact) still blocking build.',
    decisionsAction: 'Resolve Decisions',
    evidenceTitle: '4. Source Coverage',
    evidenceSummary:
      '{verified} of {confirmed} confirmed requirements are matched to exact quotes in the original client message.',
    evidenceAction: 'Check Requirement Sources',

    // Verdicts
    verdictGo: 'Go — Ready for Engineering',
    verdictGoDetail: 'Requirements are verified, contradictions are cleared, and key decisions are resolved.',
    verdictAlmost: 'Almost Ready — Clarify Before Starting',
    verdictAlmostDetail: 'Core requirements are clear, though a few open questions should be confirmed with the client.',
    verdictWait: 'Wait — Confirm Key Details First',
    verdictWaitDetail:
      'Several open decisions, missing details, or conflicting statements should be settled before work begins.',
  },
  {
    hi: {
      title: 'प्रोजेक्ट की तैयारी',
      subtitle: 'पूर्णता, स्पष्टता, खुले फ़ैसलों और स्रोत कवरेज के आधार पर प्रोजेक्ट से पहले की जाँच:',
      viewFinalBrief: 'अंतिम प्रोजेक्ट ब्रीफ़ देखें',
      preBuildGate: 'निर्माण से पहले की जाँच',
      compositeHealth: 'समग्र स्थिति',

      completenessTitle: '1. स्कोप की पूर्णता',
      completenessOk: '{confirmed} पुष्ट आवश्यकताएँ और {criteria} स्वीकृति मानदंड दर्ज हैं।',
      completenessMissing: '{count} ज़रूरी पूर्व-शर्तें अनुपस्थित हैं, जिन्हें इंजीनियरिंग शुरू होने से पहले स्पष्ट करना होगा।',
      completenessAction: 'अनुपस्थित आइटम देखें',
      clarityTitle: '2. आवश्यकताओं की स्पष्टता और विरोधाभास',
      clarityOk: 'कोई भी अस्पष्ट शर्त या विरोधाभासी कथन अनसुलझा नहीं बचा है।',
      clarityIssues: '{unclear} अस्पष्ट आवश्यकताएँ और {risks} खुले विरोधाभास/जोखिम।',
      clarityAction: 'विरोधाभास जाँचें',
      decisionsTitle: '3. फ़ैसलों का समाधान',
      decisionsOk: 'आर्किटेक्चर और स्कोप से जुड़े सभी फ़ैसलों का पुष्ट समाधान हो चुका है।',
      decisionsOpen: '{count} खुले फ़ैसले ({highImpact} उच्च प्रभाव वाले) अब भी निर्माण को रोक रहे हैं।',
      decisionsAction: 'फ़ैसले सुलझाएँ',
      evidenceTitle: '4. स्रोत कवरेज',
      evidenceSummary:
        '{confirmed} पुष्ट आवश्यकताओं में से {verified} मूल क्लाइंट संदेश के सटीक उद्धरणों से मेल खाती हैं।',
      evidenceAction: 'आवश्यकताओं के स्रोत जाँचें',

      verdictGo: 'आगे बढ़ें — इंजीनियरिंग के लिए तैयार',
      verdictGoDetail: 'आवश्यकताओं की पुष्टि हो चुकी है, विरोधाभास दूर हो गए हैं और मुख्य फ़ैसले सुलझ चुके हैं।',
      verdictAlmost: 'लगभग तैयार — शुरू करने से पहले स्पष्ट करें',
      verdictAlmostDetail: 'मुख्य आवश्यकताएँ स्पष्ट हैं, लेकिन कुछ खुले सवालों की पुष्टि क्लाइंट से कर लेनी चाहिए।',
      verdictWait: 'रुकें — पहले मुख्य बातों की पुष्टि करें',
      verdictWaitDetail:
        'काम शुरू होने से पहले कई खुले फ़ैसले, अनुपस्थित जानकारी या विरोधाभासी कथन सुलझा लेने चाहिए।',
    },
    mr: {
      title: 'प्रकल्पाची तयारी',
      subtitle: 'पूर्णता, स्पष्टता, प्रलंबित निर्णय आणि स्रोत कव्हरेज यांच्या आधारे प्रकल्पपूर्व तपासणी:',
      viewFinalBrief: 'अंतिम प्रकल्प ब्रीफ पहा',
      preBuildGate: 'बांधणीपूर्व तपासणी',
      compositeHealth: 'एकूण स्थिती',

      completenessTitle: '1. स्कोपची पूर्णता',
      completenessOk: '{confirmed} निश्चित आवश्यकता आणि {criteria} स्वीकृती निकष नोंदवले आहेत.',
      completenessMissing: '{count} आवश्यक पूर्वअटी गहाळ आहेत, ज्या इंजिनिअरिंग सुरू होण्यापूर्वी स्पष्ट करणे आवश्यक आहे.',
      completenessAction: 'गहाळ बाबी पहा',
      clarityTitle: '2. आवश्यकतांची स्पष्टता आणि विरोधाभास',
      clarityOk: 'कोणतेही अस्पष्ट कलम किंवा परस्परविरोधी विधान अनिर्णित राहिलेले नाही.',
      clarityIssues: '{unclear} अस्पष्ट आवश्यकता आणि {risks} प्रलंबित विरोधाभास/जोखीम.',
      clarityAction: 'विरोधाभास तपासा',
      decisionsTitle: '3. निर्णयांचे निराकरण',
      decisionsOk: 'आर्किटेक्चर आणि स्कोपविषयक सर्व निर्णयांचे निश्चित निराकरण झाले आहे.',
      decisionsOpen: '{count} प्रलंबित निर्णय ({highImpact} जास्त परिणाम करणारे) अजूनही बांधणी अडवत आहेत.',
      decisionsAction: 'निर्णय सोडवा',
      evidenceTitle: '4. स्रोत कव्हरेज',
      evidenceSummary:
        '{confirmed} निश्चित आवश्यकतांपैकी {verified} मूळ क्लायंट संदेशातील अचूक अवतरणांशी जुळतात.',
      evidenceAction: 'आवश्यकतांचे स्रोत तपासा',

      verdictGo: 'पुढे जा — इंजिनिअरिंगसाठी तयार',
      verdictGoDetail: 'आवश्यकतांची पडताळणी झाली आहे, विरोधाभास दूर झाले आहेत आणि महत्त्वाचे निर्णय सोडवले आहेत.',
      verdictAlmost: 'जवळजवळ तयार — सुरू करण्यापूर्वी स्पष्ट करा',
      verdictAlmostDetail: 'मुख्य आवश्यकता स्पष्ट आहेत, पण काही प्रलंबित प्रश्नांची क्लायंटकडून पुष्टी करून घ्यावी.',
      verdictWait: 'थांबा — आधी महत्त्वाचे तपशील निश्चित करा',
      verdictWaitDetail:
        'काम सुरू होण्यापूर्वी अनेक प्रलंबित निर्णय, गहाळ तपशील किंवा परस्परविरोधी विधाने निकाली काढणे आवश्यक आहे.',
    },
  }
);
