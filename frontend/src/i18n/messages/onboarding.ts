import { defineMessages } from '../core';

/** Guided product tour (callout steps + completion panel). */
export default defineMessages(
  {
    // Callout chrome
    stepOf: '{current} of {total}',
    exitTutorial: 'Exit tutorial',
    examplePrefix: 'Example:',
    skipTutorial: 'Skip Tutorial',
    finish: 'Finish',

    // Completion panel
    tourComplete: 'Tour Complete',
    readyHeading: "You're ready to get started!",
    readyDescription: "Let's turn your next client conversation into a clear project plan.",
    createFirstProject: 'Create My First Project',
    exploreDashboard: 'Explore Dashboard',

    // Steps
    dashboardSection: 'Dashboard',
    dashboardHeading: "Let's get your project ready before you build.",
    dashboardDescription:
      'Your starting hub to see active projects, readiness scores, and open questions at a glance.',

    myProjectsSection: 'My Projects',
    myProjectsHeading: 'View and switch between client projects.',
    myProjectsDescription:
      'All of your client projects live here so you can check progress and readiness anytime.',

    newProjectSection: '1 · Capture Request',
    newProjectHeading: 'Start a project from client notes.',
    newProjectDescription:
      'Paste messy emails, chats, or call notes here to organize requirements right away.',

    projectInsightsSection: '2 · Review Insights',
    projectInsightsHeading: 'See what is clear and what is missing.',
    projectInsightsDescription:
      'Quickly spot confirmed requirements, unclear notes, missing details, and conflicting requests.',

    requirementSourcesSection: '3 · Verify Sources',
    requirementSourcesHeading: 'Check original client messages.',
    requirementSourcesDescription:
      'See the exact client quote supporting each requirement so nothing is guessed.',

    openDecisionsSection: '4 · Spot Open Decisions',
    openDecisionsHeading: 'Catch unanswered choices early.',
    openDecisionsDescription:
      'Confirm missing details with your client before design or development begins.',
    openDecisionsExample:
      'The client asked for payments, but did not say which payment methods are needed.',

    questionsForClientSection: '5 · Prepare Questions',
    questionsForClientHeading: 'Turn gaps into clear client questions.',
    questionsForClientDescription:
      'Review and edit the prioritized questions you want your client to answer.',

    clientSharingSection: '6 · Send & Collect Replies',
    clientSharingHeading: 'Share a private link and view answers.',
    clientSharingDescription:
      'Invite clients in Client Invitations and read their submitted replies in Client Responses.',

    clientMemorySection: 'Client Memory',
    clientMemoryHeading: 'Reuse approved preferences for returning clients.',
    clientMemoryDescription:
      'Store approved tech stacks or design rules per client and review suggestions before applying.',

    meetingsSection: 'Meetings & Google Meet',
    meetingsHeading: 'Schedule real clarification calls.',
    meetingsDescription:
      'Connect Google Calendar to book Google Meet sessions tied to open questions or scope updates.',

    clarificationTrackerSection: '7 · Confirm Answers',
    clarificationTrackerHeading: 'Check whether replies settled the question.',
    clarificationTrackerDescription:
      'See which answers resolved an item and send quick follow-ups for vague replies.',

    changeTrackerSection: '8 · Track Changes',
    changeTrackerHeading: 'Compare updates when scope shifts.',
    changeTrackerDescription:
      'Spot newly requested features, removed items, or changed expectations over time.',

    scopePrioritiesSection: '9 · Set Priorities',
    scopePrioritiesHeading: 'Agree on essential vs optional work.',
    scopePrioritiesDescription:
      'Sort features into Essential, Important, or Nice to Have so launch goals stay clear.',

    designAlignmentSection: '10 · Align on Screens',
    designAlignmentHeading: 'Preview layouts together early.',
    designAlignmentDescription:
      'Walk through interactive screen previews with your client so design expectations match.',

    projectReadinessSection: '11 · Check Readiness',
    projectReadinessHeading: 'Confirm the project is ready to build.',
    projectReadinessDescription:
      'Get a final check across completeness, clarity, and settled client decisions.',

    finalBriefSection: '12 · Share Final Plan',
    finalBriefHeading: 'Export your Final Project Brief.',
    finalBriefDescription:
      'Turn everything you clarified into a structured brief to guide work and share.',

    settingsSection: 'Settings',
    settingsHeading: 'Adjust preferences or replay anytime.',
    settingsDescription:
      'Manage workspace defaults, account security, or restart this Product Tour whenever needed.',
  },
  {
    hi: {
      stepOf: '{total} में से {current}',
      exitTutorial: 'ट्यूटोरियल से बाहर निकलें',
      examplePrefix: 'उदाहरण:',
      skipTutorial: 'ट्यूटोरियल छोड़ें',
      finish: 'पूरा करें',

      tourComplete: 'टूर पूरा हुआ',
      readyHeading: 'अब आप शुरू करने के लिए तैयार हैं!',
      readyDescription: 'चलिए, क्लाइंट से अपनी अगली बातचीत को एक स्पष्ट प्रोजेक्ट प्लान में बदलें।',
      createFirstProject: 'मेरा पहला प्रोजेक्ट बनाएँ',
      exploreDashboard: 'डैशबोर्ड देखें',

      dashboardSection: 'डैशबोर्ड',
      dashboardHeading: 'काम शुरू करने से पहले अपने प्रोजेक्ट को तैयार करें।',
      dashboardDescription:
        'आपका शुरुआती केंद्र, जहाँ सक्रिय प्रोजेक्ट, तैयारी स्कोर और लंबित प्रश्न एक नज़र में दिखते हैं।',

      myProjectsSection: 'मेरे प्रोजेक्ट',
      myProjectsHeading: 'क्लाइंट प्रोजेक्ट देखें और उनके बीच स्विच करें।',
      myProjectsDescription:
        'आपके सभी क्लाइंट प्रोजेक्ट यहीं हैं, ताकि आप कभी भी प्रगति और तैयारी जाँच सकें।',

      newProjectSection: '1 · अनुरोध दर्ज करें',
      newProjectHeading: 'क्लाइंट के नोट्स से प्रोजेक्ट शुरू करें।',
      newProjectDescription:
        'बिखरे हुए ईमेल, चैट या कॉल नोट्स यहाँ पेस्ट करें और आवश्यकताओं को तुरंत व्यवस्थित करें।',

      projectInsightsSection: '2 · इनसाइट्स देखें',
      projectInsightsHeading: 'देखें क्या स्पष्ट है और क्या छूट गया है।',
      projectInsightsDescription:
        'पुष्ट आवश्यकताएँ, अस्पष्ट नोट्स, छूटी जानकारी और परस्पर विरोधी अनुरोध तुरंत पहचानें।',

      requirementSourcesSection: '3 · स्रोत सत्यापित करें',
      requirementSourcesHeading: 'क्लाइंट के मूल संदेश जाँचें।',
      requirementSourcesDescription:
        'हर आवश्यकता के पीछे क्लाइंट का सटीक उद्धरण देखें, ताकि कुछ भी अनुमान पर न रहे।',

      openDecisionsSection: '4 · लंबित निर्णय पहचानें',
      openDecisionsHeading: 'अनुत्तरित विकल्पों को समय रहते पकड़ें।',
      openDecisionsDescription:
        'डिज़ाइन या डेवलपमेंट शुरू होने से पहले छूटी जानकारी की क्लाइंट से पुष्टि करें।',
      openDecisionsExample:
        'क्लाइंट ने पेमेंट की सुविधा माँगी, लेकिन यह नहीं बताया कि कौन-से पेमेंट तरीके चाहिए।',

      questionsForClientSection: '5 · प्रश्न तैयार करें',
      questionsForClientHeading: 'कमियों को क्लाइंट के लिए स्पष्ट प्रश्नों में बदलें।',
      questionsForClientDescription:
        'प्राथमिकता के अनुसार क्रमबद्ध उन प्रश्नों की समीक्षा और संपादन करें, जिनके जवाब आप क्लाइंट से चाहते हैं।',

      clientSharingSection: '6 · भेजें और जवाब पाएँ',
      clientSharingHeading: 'निजी लिंक साझा करें और जवाब देखें।',
      clientSharingDescription:
        '‘क्लाइंट आमंत्रण’ से क्लाइंट को आमंत्रित करें और उनके भेजे जवाब ‘क्लाइंट के जवाब’ में पढ़ें।',

      clientMemorySection: 'क्लाइंट मेमोरी',
      clientMemoryHeading: 'दोबारा आने वाले क्लाइंट के लिए स्वीकृत पसंद फिर से इस्तेमाल करें।',
      clientMemoryDescription:
        'हर क्लाइंट के स्वीकृत टेक स्टैक या डिज़ाइन नियम सहेजें और लागू करने से पहले सुझावों की समीक्षा करें।',

      meetingsSection: 'मीटिंग्स और Google Meet',
      meetingsHeading: 'स्पष्टीकरण के लिए असली कॉल शेड्यूल करें।',
      meetingsDescription:
        'लंबित प्रश्नों या स्कोप अपडेट से जुड़े Google Meet सेशन बुक करने के लिए Google Calendar कनेक्ट करें।',

      clarificationTrackerSection: '7 · जवाबों की पुष्टि करें',
      clarificationTrackerHeading: 'जाँचें कि जवाबों से प्रश्न सुलझा या नहीं।',
      clarificationTrackerDescription:
        'देखें किन जवाबों से कोई मुद्दा हल हुआ, और अस्पष्ट जवाबों पर तुरंत फ़ॉलो-अप भेजें।',

      changeTrackerSection: '8 · बदलाव ट्रैक करें',
      changeTrackerHeading: 'स्कोप बदलने पर अपडेट की तुलना करें।',
      changeTrackerDescription:
        'समय के साथ नए माँगे गए फ़ीचर, हटाए गए आइटम या बदली हुई अपेक्षाएँ पहचानें।',

      scopePrioritiesSection: '9 · प्राथमिकताएँ तय करें',
      scopePrioritiesHeading: 'ज़रूरी और वैकल्पिक काम पर सहमति बनाएँ।',
      scopePrioritiesDescription:
        'फ़ीचर्स को ‘ज़रूरी’, ‘महत्वपूर्ण’ या ‘हो तो अच्छा’ में बाँटें, ताकि लॉन्च के लक्ष्य स्पष्ट रहें।',

      designAlignmentSection: '10 · स्क्रीन पर सहमति',
      designAlignmentHeading: 'लेआउट का पूर्वावलोकन साथ मिलकर जल्दी करें।',
      designAlignmentDescription:
        'क्लाइंट के साथ इंटरैक्टिव स्क्रीन प्रीव्यू देखें, ताकि डिज़ाइन की अपेक्षाएँ मेल खाएँ।',

      projectReadinessSection: '11 · तैयारी जाँचें',
      projectReadinessHeading: 'पुष्टि करें कि प्रोजेक्ट काम शुरू करने के लिए तैयार है।',
      projectReadinessDescription:
        'पूर्णता, स्पष्टता और क्लाइंट के तय निर्णयों पर अंतिम जाँच पाएँ।',

      finalBriefSection: '12 · अंतिम प्लान साझा करें',
      finalBriefHeading: 'अपना अंतिम प्रोजेक्ट ब्रीफ़ एक्सपोर्ट करें।',
      finalBriefDescription:
        'जो कुछ भी आपने स्पष्ट किया है, उसे काम का मार्गदर्शन करने और साझा करने के लिए एक व्यवस्थित ब्रीफ़ में बदलें।',

      settingsSection: 'सेटिंग्स',
      settingsHeading: 'पसंद बदलें या टूर कभी भी दोबारा देखें।',
      settingsDescription:
        'वर्कस्पेस डिफ़ॉल्ट और अकाउंट सुरक्षा संभालें, या ज़रूरत पड़ने पर यह प्रोडक्ट टूर फिर से शुरू करें।',
    },
    mr: {
      stepOf: '{total} पैकी {current}',
      exitTutorial: 'ट्यूटोरियलमधून बाहेर पडा',
      examplePrefix: 'उदाहरण:',
      skipTutorial: 'ट्यूटोरियल वगळा',
      finish: 'पूर्ण करा',

      tourComplete: 'टूर पूर्ण झाली',
      readyHeading: 'तुम्ही सुरुवात करण्यास तयार आहात!',
      readyDescription: 'चला, क्लायंटसोबतच्या पुढच्या संवादाचे स्पष्ट प्रकल्प आराखड्यात रूपांतर करूया.',
      createFirstProject: 'माझा पहिला प्रकल्प तयार करा',
      exploreDashboard: 'डॅशबोर्ड पहा',

      dashboardSection: 'डॅशबोर्ड',
      dashboardHeading: 'काम सुरू करण्यापूर्वी तुमचा प्रकल्प तयार करूया.',
      dashboardDescription:
        'तुमचे सुरुवातीचे केंद्र, जिथे सक्रिय प्रकल्प, तयारी स्कोअर आणि प्रलंबित प्रश्न एका नजरेत दिसतात.',

      myProjectsSection: 'माझे प्रकल्प',
      myProjectsHeading: 'क्लायंट प्रकल्प पहा आणि त्यांच्यात बदल करा.',
      myProjectsDescription:
        'तुमचे सर्व क्लायंट प्रकल्प इथेच आहेत, त्यामुळे तुम्ही कधीही प्रगती आणि तयारी तपासू शकता.',

      newProjectSection: '1 · विनंती नोंदवा',
      newProjectHeading: 'क्लायंटच्या नोट्सवरून प्रकल्प सुरू करा.',
      newProjectDescription:
        'विस्कळीत ईमेल, चॅट किंवा कॉलच्या नोट्स इथे पेस्ट करा आणि आवश्यकता लगेच व्यवस्थित करा.',

      projectInsightsSection: '2 · इनसाइट्स पहा',
      projectInsightsHeading: 'काय स्पष्ट आहे आणि काय राहिले आहे ते पहा.',
      projectInsightsDescription:
        'निश्चित आवश्यकता, अस्पष्ट नोट्स, गहाळ तपशील आणि परस्परविरोधी विनंत्या पटकन ओळखा.',

      requirementSourcesSection: '3 · स्रोत पडताळा',
      requirementSourcesHeading: 'क्लायंटचे मूळ संदेश तपासा.',
      requirementSourcesDescription:
        'प्रत्येक आवश्यकतेमागचे क्लायंटचे नेमके अवतरण पहा, म्हणजे काहीही अंदाजावर राहणार नाही.',

      openDecisionsSection: '4 · प्रलंबित निर्णय ओळखा',
      openDecisionsHeading: 'उत्तर न मिळालेले पर्याय वेळीच ओळखा.',
      openDecisionsDescription:
        'डिझाइन किंवा डेव्हलपमेंट सुरू होण्यापूर्वी गहाळ तपशिलांची क्लायंटकडून खात्री करून घ्या.',
      openDecisionsExample:
        'क्लायंटने पेमेंटची सुविधा मागितली, पण कोणत्या पेमेंट पद्धती हव्या आहेत ते सांगितले नाही.',

      questionsForClientSection: '5 · प्रश्न तयार करा',
      questionsForClientHeading: 'त्रुटींचे क्लायंटसाठी स्पष्ट प्रश्नांत रूपांतर करा.',
      questionsForClientDescription:
        'क्लायंटकडून ज्यांची उत्तरे हवी आहेत, अशा प्राधान्यक्रमाने लावलेल्या प्रश्नांचे पुनरावलोकन आणि संपादन करा.',

      clientSharingSection: '6 · पाठवा आणि उत्तरे मिळवा',
      clientSharingHeading: 'खाजगी लिंक शेअर करा आणि उत्तरे पहा.',
      clientSharingDescription:
        '‘क्लायंट आमंत्रणे’ मधून क्लायंटना आमंत्रित करा आणि त्यांनी पाठवलेली उत्तरे ‘क्लायंटची उत्तरे’ मध्ये वाचा.',

      clientMemorySection: 'क्लायंट मेमरी',
      clientMemoryHeading: 'परत येणाऱ्या क्लायंटसाठी मंजूर पसंती पुन्हा वापरा.',
      clientMemoryDescription:
        'प्रत्येक क्लायंटचे मंजूर टेक स्टॅक किंवा डिझाइन नियम जतन करा आणि लागू करण्यापूर्वी सूचनांचे पुनरावलोकन करा.',

      meetingsSection: 'मीटिंग्ज आणि Google Meet',
      meetingsHeading: 'स्पष्टीकरणासाठी प्रत्यक्ष कॉल शेड्यूल करा.',
      meetingsDescription:
        'प्रलंबित प्रश्न किंवा स्कोप अपडेटशी जोडलेली Google Meet सत्रे बुक करण्यासाठी Google Calendar कनेक्ट करा.',

      clarificationTrackerSection: '7 · उत्तरांची खात्री करा',
      clarificationTrackerHeading: 'उत्तरांमुळे प्रश्न सुटला का ते तपासा.',
      clarificationTrackerDescription:
        'कोणत्या उत्तरांमुळे मुद्दा सुटला ते पहा आणि अस्पष्ट उत्तरांसाठी लगेच फॉलो-अप पाठवा.',

      changeTrackerSection: '8 · बदल ट्रॅक करा',
      changeTrackerHeading: 'स्कोप बदलल्यावर अपडेट्सची तुलना करा.',
      changeTrackerDescription:
        'कालांतराने नव्याने मागितलेली फीचर्स, काढलेल्या गोष्टी किंवा बदललेल्या अपेक्षा ओळखा.',

      scopePrioritiesSection: '9 · प्राधान्यक्रम ठरवा',
      scopePrioritiesHeading: 'आवश्यक आणि ऐच्छिक कामावर एकमत करा.',
      scopePrioritiesDescription:
        'फीचर्सची ‘आवश्यक’, ‘महत्त्वाचे’ किंवा ‘असल्यास उत्तम’ अशी विभागणी करा, म्हणजे लॉन्चची उद्दिष्टे स्पष्ट राहतील.',

      designAlignmentSection: '10 · स्क्रीनवर एकमत',
      designAlignmentHeading: 'लेआउटचे पूर्वावलोकन लवकर एकत्र करा.',
      designAlignmentDescription:
        'क्लायंटसोबत इंटरॅक्टिव्ह स्क्रीन प्रिव्ह्यू पाहा, म्हणजे डिझाइनच्या अपेक्षा जुळतील.',

      projectReadinessSection: '11 · तयारी तपासा',
      projectReadinessHeading: 'प्रकल्प काम सुरू करण्यास तयार आहे याची खात्री करा.',
      projectReadinessDescription:
        'पूर्णता, स्पष्टता आणि क्लायंटचे ठरलेले निर्णय यांची अंतिम तपासणी मिळवा.',

      finalBriefSection: '12 · अंतिम आराखडा शेअर करा',
      finalBriefHeading: 'तुमचा अंतिम प्रकल्प ब्रीफ एक्सपोर्ट करा.',
      finalBriefDescription:
        'तुम्ही स्पष्ट केलेल्या सर्व गोष्टींचे कामाला दिशा देणाऱ्या आणि शेअर करता येणाऱ्या सुव्यवस्थित ब्रीफमध्ये रूपांतर करा.',

      settingsSection: 'सेटिंग्ज',
      settingsHeading: 'पसंती बदला किंवा टूर कधीही पुन्हा पहा.',
      settingsDescription:
        'वर्कस्पेस डिफॉल्ट्स आणि खाते सुरक्षा व्यवस्थापित करा, किंवा गरज असेल तेव्हा ही प्रॉडक्ट टूर पुन्हा सुरू करा.',
    },
  }
);
