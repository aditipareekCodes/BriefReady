import { defineMessages } from '../core';

/** Workspace dashboard (OverviewPage). */
export default defineMessages(
  {
    taglineShort: 'Clarity Before Code',
    nameFallback: 'there',
    welcome: 'Welcome, {name}',
    welcomeBack: 'Welcome back, {name}',

    // Empty workspace
    emptyIntro:
      'Your freelancer workspace is ready. Start a project from client notes or load sample projects to explore.',
    noProjectsTitle: 'No projects yet',
    noProjectsDescription:
      'Start by pasting client emails, messages, or call notes, or load sample projects to explore BriefReady.',
    createFirstProject: 'Create Your First Project',

    // Header
    intro:
      'Review requirements supported by client messages, resolve open decisions, and prepare a clear project plan before work begins.',
    whatToDoNext: 'What to do next:',
    nextStep:
      'Confirm unclear requirements under {page} and resolve open questions with your client before sharing the Final Project Brief.',
    replayTourLink: 'Replay Product Tour →',

    // KPI cards
    keyMetricsLabel: 'Key project metrics',
    totalProjects: 'Total Projects',
    totalProjectsSubtitle: '{sample} sample · {custom} custom',
    readyToBuildProjects: 'Ready-to-Build Projects',
    readyToBuildSubtitle: 'Readiness 80%+ & open items cleared',
    decisionsAwaiting: 'Decisions Awaiting Confirmation',
    highImpactToConfirm: '{count} high-impact items to confirm',
    openDecisionsHelp:
      "Choices that still need your client's confirmation before work begins, such as payment methods or delivery dates.",
    averageAcrossProjects: 'Average across active projects',
    healthy: 'Healthy',
    needsReview: 'Needs Review',
    readinessHelp:
      'Shows how much of your project is clearly backed by client messages with open questions answered.',

    // Chart
    chartTitle: 'Requirement Verification Across Projects',
    chartSubtitle: 'Confirmed client statements vs. unclear clauses and missing prerequisites',
    chartFooter: 'Confirmed items stay linked to exact original client messages so nothing gets assumed.',
    inspectSources: 'Inspect Requirement Sources →',

    // Active focus project
    activeFocusProject: 'Active Focus Project',
    supportedRequirements: '{count} supported requirements',
    openSuffix: 'open',
    unclearOrMissing: '{count} unclear or missing',
    noConflicts: 'No conflicting information',
    noConflictsDescription: 'All client statements are consistent and supported by client messages.',
    openProjectInsights: 'Open Project Insights',

    // Recent projects
    recentProjects: 'Recent Projects',
    recentProjectsSubtitle: 'Select any project to view its insights and open questions',
    columnProject: 'Project',
    columnStatus: 'Status',
    columnReadiness: 'Readiness',
    columnDebt: 'Debt',
    columnAction: 'Action',
    noMatchingBriefs: 'No briefs match the current filter.',
    demoBadge: 'DEMO',
    updated: 'Updated {date}',
    points: '{count} pts',
    showingProjects: 'Showing {shown} of {total} projects',
    viewAllProjects: 'View All Projects →',

    // Decision inbox
    decisionInbox: 'Open Decisions Inbox',
    openCount: '{count} open',
    decisionInboxSubtitle: 'Confirming these items increases Project Readiness right away',
    openDecisionsLink: 'Open Decisions →',
    allDecisionsConfirmed: 'All Decisions Confirmed',
    noOpenBlockers: 'No open blockers remain across your active projects.',
    dependencyOne: '{count} dependency',
    dependencyMany: '{count} dependencies',
    ask: 'Ask',
    resolve: 'Resolve',
    targetThreshold: 'Target threshold: 80+ ready',
    requirementHealth: 'Requirement Health',
    requirementHealthScope: 'Requirement health scope',
    recentActivity: 'Recent Activity',
    noRecentActivity: 'No recent activity',
    recentActivityEmpty: 'Updates will appear here as briefs, scope changes, and client responses arrive.',
    demoEyebrow: 'Product demo',
    demoTitle: 'Watch Product Demo',
    demoDescription: 'See how a vague client request becomes a clear, client-confirmed project brief, using one example project from start to finish.',
    demoUnavailable: 'The product demo video will be available here soon.',
    demoWatch: 'Watch the demo',
    demoPlay: 'Play the product demo video',
    demoPlayWithDuration: 'Play the product demo video ({duration})',
    demoClose: 'Close video',
    demoCaptionsHint: 'Use the player controls for play, volume, captions and full screen.',
    demoControlsHint: 'Use the player controls for play, volume and full screen.',
    demoUnsupported: 'Your browser cannot play this video.',
  },
  {
    hi: {
      taglineShort: 'कोड से पहले स्पष्टता',
      nameFallback: 'साथी',
      welcome: 'स्वागत है, {name}',
      welcomeBack: 'फिर से स्वागत है, {name}',

      emptyIntro:
        'आपका फ़्रीलांसर वर्कस्पेस तैयार है। क्लाइंट के नोट्स से प्रोजेक्ट शुरू करें या देखने के लिए सैंपल प्रोजेक्ट लोड करें।',
      noProjectsTitle: 'अभी कोई प्रोजेक्ट नहीं है',
      noProjectsDescription:
        'क्लाइंट के ईमेल, संदेश या कॉल नोट्स पेस्ट करके शुरू करें, या BriefReady को जानने के लिए सैंपल प्रोजेक्ट लोड करें।',
      createFirstProject: 'अपना पहला प्रोजेक्ट बनाएँ',

      intro:
        'क्लाइंट के संदेशों से समर्थित आवश्यकताओं की समीक्षा करें, लंबित निर्णय सुलझाएँ और काम शुरू होने से पहले एक स्पष्ट प्रोजेक्ट प्लान तैयार करें।',
      whatToDoNext: 'आगे क्या करें:',
      nextStep:
        '{page} में अस्पष्ट आवश्यकताओं की पुष्टि करें और अंतिम प्रोजेक्ट ब्रीफ़ साझा करने से पहले क्लाइंट के साथ लंबित प्रश्न सुलझाएँ।',
      replayTourLink: 'प्रोडक्ट टूर फिर से देखें →',

      keyMetricsLabel: 'प्रोजेक्ट के मुख्य आँकड़े',
      totalProjects: 'कुल प्रोजेक्ट',
      totalProjectsSubtitle: '{sample} सैंपल · {custom} आपके',
      readyToBuildProjects: 'काम के लिए तैयार प्रोजेक्ट',
      readyToBuildSubtitle: 'तैयारी 80%+ और लंबित आइटम पूरे',
      decisionsAwaiting: 'पुष्टि की प्रतीक्षा में निर्णय',
      highImpactToConfirm: '{count} उच्च प्रभाव वाले आइटम की पुष्टि बाकी',
      openDecisionsHelp:
        'ऐसे विकल्प जिन पर काम शुरू होने से पहले क्लाइंट की पुष्टि ज़रूरी है, जैसे पेमेंट के तरीके या डिलीवरी की तारीखें।',
      averageAcrossProjects: 'सक्रिय प्रोजेक्ट का औसत',
      healthy: 'अच्छी स्थिति',
      needsReview: 'समीक्षा ज़रूरी',
      readinessHelp:
        'दिखाता है कि आपके प्रोजेक्ट का कितना हिस्सा क्लाइंट के संदेशों से स्पष्ट रूप से समर्थित है और लंबित प्रश्नों के जवाब मिल चुके हैं।',

      chartTitle: 'सभी प्रोजेक्ट में आवश्यकताओं का सत्यापन',
      chartSubtitle: 'पुष्ट क्लाइंट कथन बनाम अस्पष्ट बातें और छूटी हुई पूर्व-शर्तें',
      chartFooter: 'पुष्ट आइटम क्लाइंट के मूल संदेशों से जुड़े रहते हैं, ताकि कुछ भी मान न लिया जाए।',
      inspectSources: 'आवश्यकताओं के स्रोत देखें →',

      activeFocusProject: 'फ़ोकस वाला सक्रिय प्रोजेक्ट',
      supportedRequirements: '{count} समर्थित आवश्यकताएँ',
      openSuffix: 'लंबित',
      unclearOrMissing: '{count} अस्पष्ट या अनुपस्थित',
      noConflicts: 'कोई विरोधाभासी जानकारी नहीं',
      noConflictsDescription: 'क्लाइंट के सभी कथन एक-दूसरे से मेल खाते हैं और क्लाइंट के संदेशों से समर्थित हैं।',
      openProjectInsights: 'प्रोजेक्ट इनसाइट्स खोलें',

      recentProjects: 'हाल के प्रोजेक्ट',
      recentProjectsSubtitle: 'इनसाइट्स और लंबित प्रश्न देखने के लिए कोई भी प्रोजेक्ट चुनें',
      columnProject: 'प्रोजेक्ट',
      columnStatus: 'स्थिति',
      columnReadiness: 'तैयारी',
      columnDebt: 'अनुमान ऋण',
      columnAction: 'कार्रवाई',
      noMatchingBriefs: 'मौजूदा फ़िल्टर से कोई ब्रीफ़ मेल नहीं खाता।',
      demoBadge: 'डेमो',
      updated: '{date} को अपडेट',
      points: '{count} अंक',
      showingProjects: '{total} में से {shown} प्रोजेक्ट दिखाए जा रहे हैं',
      viewAllProjects: 'सभी प्रोजेक्ट देखें →',

      decisionInbox: 'लंबित निर्णयों का इनबॉक्स',
      openCount: '{count} लंबित',
      decisionInboxSubtitle: 'इन आइटम की पुष्टि करते ही प्रोजेक्ट तैयारी तुरंत बढ़ती है',
      openDecisionsLink: 'लंबित निर्णय →',
      allDecisionsConfirmed: 'सभी निर्णयों की पुष्टि हो गई',
      noOpenBlockers: 'आपके सक्रिय प्रोजेक्ट में कोई रुकावट बाकी नहीं है।',
      dependencyOne: '{count} निर्भरता',
      dependencyMany: '{count} निर्भरताएँ',
      ask: 'पूछें',
      resolve: 'सुलझाएँ',
      targetThreshold: 'लक्ष्य सीमा: 80+ तैयार',
      requirementHealth: 'आवश्यकताओं की स्थिति',
      requirementHealthScope: 'आवश्यकता स्थिति का दायरा',
      recentActivity: 'हाल की गतिविधि',
      noRecentActivity: 'कोई हाल की गतिविधि नहीं',
      recentActivityEmpty: 'ब्रीफ़, स्कोप बदलाव और क्लाइंट के जवाब आने पर अपडेट यहाँ दिखेंगे।',
      demoEyebrow: 'प्रोडक्ट डेमो',
      demoTitle: 'प्रोडक्ट डेमो देखें',
      demoDescription: 'देखें कि क्लाइंट का अस्पष्ट अनुरोध कैसे एक स्पष्ट, क्लाइंट-पुष्ट प्रोजेक्ट ब्रीफ़ बनता है — शुरू से अंत तक एक ही उदाहरण प्रोजेक्ट के साथ।',
      demoUnavailable: 'प्रोडक्ट डेमो वीडियो जल्द ही यहाँ उपलब्ध होगा।',
      demoWatch: 'डेमो देखें',
      demoPlay: 'प्रोडक्ट डेमो वीडियो चलाएँ',
      demoPlayWithDuration: 'प्रोडक्ट डेमो वीडियो चलाएँ ({duration})',
      demoClose: 'वीडियो बंद करें',
      demoCaptionsHint: 'चलाने, आवाज़, कैप्शन और फ़ुल स्क्रीन के लिए प्लेयर नियंत्रण का उपयोग करें।',
      demoControlsHint: 'चलाने, आवाज़ और फ़ुल स्क्रीन के लिए प्लेयर नियंत्रण का उपयोग करें।',
      demoUnsupported: 'आपका ब्राउज़र यह वीडियो नहीं चला सकता।',
    },
    mr: {
      taglineShort: 'कोडपूर्वी स्पष्टता',
      nameFallback: 'मित्रा',
      welcome: 'स्वागत आहे, {name}',
      welcomeBack: 'पुन्हा स्वागत आहे, {name}',

      emptyIntro:
        'तुमचे फ्रीलान्सर वर्कस्पेस तयार आहे. क्लायंटच्या नोट्सवरून प्रकल्प सुरू करा किंवा पाहण्यासाठी नमुना प्रकल्प लोड करा.',
      noProjectsTitle: 'अजून कोणताही प्रकल्प नाही',
      noProjectsDescription:
        'क्लायंटचे ईमेल, संदेश किंवा कॉलच्या नोट्स पेस्ट करून सुरुवात करा, किंवा BriefReady जाणून घेण्यासाठी नमुना प्रकल्प लोड करा.',
      createFirstProject: 'तुमचा पहिला प्रकल्प तयार करा',

      intro:
        'क्लायंटच्या संदेशांवर आधारित आवश्यकतांचे पुनरावलोकन करा, प्रलंबित निर्णय मार्गी लावा आणि काम सुरू होण्यापूर्वी स्पष्ट प्रकल्प आराखडा तयार करा.',
      whatToDoNext: 'पुढे काय करायचे:',
      nextStep:
        '{page} मध्ये अस्पष्ट आवश्यकतांची खात्री करा आणि अंतिम प्रकल्प ब्रीफ शेअर करण्यापूर्वी क्लायंटसोबत प्रलंबित प्रश्न सोडवा.',
      replayTourLink: 'प्रॉडक्ट टूर पुन्हा पहा →',

      keyMetricsLabel: 'प्रकल्पाचे मुख्य आकडे',
      totalProjects: 'एकूण प्रकल्प',
      totalProjectsSubtitle: '{sample} नमुना · {custom} तुमचे',
      readyToBuildProjects: 'कामासाठी तयार प्रकल्प',
      readyToBuildSubtitle: 'तयारी 80%+ आणि प्रलंबित बाबी पूर्ण',
      decisionsAwaiting: 'पुष्टीच्या प्रतीक्षेतील निर्णय',
      highImpactToConfirm: '{count} उच्च प्रभावाच्या बाबींची पुष्टी बाकी',
      openDecisionsHelp:
        'काम सुरू होण्यापूर्वी ज्यांवर क्लायंटची पुष्टी आवश्यक आहे असे पर्याय, उदा. पेमेंट पद्धती किंवा डिलिव्हरीच्या तारखा.',
      averageAcrossProjects: 'सक्रिय प्रकल्पांची सरासरी',
      healthy: 'चांगली स्थिती',
      needsReview: 'पुनरावलोकन आवश्यक',
      readinessHelp:
        'तुमच्या प्रकल्पाचा किती भाग क्लायंटच्या संदेशांनी स्पष्टपणे समर्थित आहे आणि प्रलंबित प्रश्नांची उत्तरे मिळाली आहेत हे दाखवते.',

      chartTitle: 'सर्व प्रकल्पांमधील आवश्यकतांची पडताळणी',
      chartSubtitle: 'निश्चित क्लायंट विधाने विरुद्ध अस्पष्ट मुद्दे आणि गहाळ पूर्वअटी',
      chartFooter: 'निश्चित बाबी क्लायंटच्या मूळ संदेशांशी जोडलेल्या राहतात, त्यामुळे काहीही गृहीत धरले जात नाही.',
      inspectSources: 'आवश्यकतांचे स्रोत तपासा →',

      activeFocusProject: 'लक्ष केंद्रित सक्रिय प्रकल्प',
      supportedRequirements: '{count} समर्थित आवश्यकता',
      openSuffix: 'प्रलंबित',
      unclearOrMissing: '{count} अस्पष्ट किंवा गहाळ',
      noConflicts: 'कोणतीही परस्परविरोधी माहिती नाही',
      noConflictsDescription: 'क्लायंटची सर्व विधाने सुसंगत आहेत आणि क्लायंटच्या संदेशांनी समर्थित आहेत.',
      openProjectInsights: 'प्रकल्प इनसाइट्स उघडा',

      recentProjects: 'अलीकडील प्रकल्प',
      recentProjectsSubtitle: 'इनसाइट्स आणि प्रलंबित प्रश्न पाहण्यासाठी कोणताही प्रकल्प निवडा',
      columnProject: 'प्रकल्प',
      columnStatus: 'स्थिती',
      columnReadiness: 'तयारी',
      columnDebt: 'गृहीतक कर्ज',
      columnAction: 'कृती',
      noMatchingBriefs: 'सध्याच्या फिल्टरशी कोणताही ब्रीफ जुळत नाही.',
      demoBadge: 'डेमो',
      updated: '{date} रोजी अपडेट',
      points: '{count} गुण',
      showingProjects: '{total} पैकी {shown} प्रकल्प दाखवत आहे',
      viewAllProjects: 'सर्व प्रकल्प पहा →',

      decisionInbox: 'प्रलंबित निर्णयांचा इनबॉक्स',
      openCount: '{count} प्रलंबित',
      decisionInboxSubtitle: 'या बाबींची पुष्टी केल्यावर प्रकल्प तयारी लगेच वाढते',
      openDecisionsLink: 'प्रलंबित निर्णय →',
      allDecisionsConfirmed: 'सर्व निर्णयांची पुष्टी झाली',
      noOpenBlockers: 'तुमच्या सक्रिय प्रकल्पांमध्ये कोणताही अडथळा शिल्लक नाही.',
      dependencyOne: '{count} अवलंबित्व',
      dependencyMany: '{count} अवलंबित्वे',
      ask: 'विचारा',
      resolve: 'सोडवा',
      targetThreshold: 'लक्ष्य मर्यादा: 80+ तयार',
      requirementHealth: 'आवश्यकतांची स्थिती',
      requirementHealthScope: 'आवश्यकता स्थितीची व्याप्ती',
      recentActivity: 'अलीकडील घडामोडी',
      noRecentActivity: 'अलीकडील कोणतीही घडामोड नाही',
      recentActivityEmpty: 'ब्रीफ, स्कोप बदल आणि क्लायंटची उत्तरे आल्यावर अपडेट येथे दिसतील.',
      demoEyebrow: 'प्रॉडक्ट डेमो',
      demoTitle: 'प्रॉडक्ट डेमो पाहा',
      demoDescription: 'क्लायंटची अस्पष्ट विनंती स्पष्ट, क्लायंटने पुष्टी केलेल्या प्रोजेक्ट ब्रीफमध्ये कशी बदलते ते पाहा — सुरुवातीपासून शेवटपर्यंत एकाच उदाहरण प्रोजेक्टसह.',
      demoUnavailable: 'प्रॉडक्ट डेमो व्हिडिओ लवकरच येथे उपलब्ध होईल.',
      demoWatch: 'डेमो पाहा',
      demoPlay: 'प्रॉडक्ट डेमो व्हिडिओ चालवा',
      demoPlayWithDuration: 'प्रॉडक्ट डेमो व्हिडिओ चालवा ({duration})',
      demoClose: 'व्हिडिओ बंद करा',
      demoCaptionsHint: 'चालवणे, आवाज, कॅप्शन आणि फुल स्क्रीनसाठी प्लेयर नियंत्रणे वापरा.',
      demoControlsHint: 'चालवणे, आवाज आणि फुल स्क्रीनसाठी प्लेयर नियंत्रणे वापरा.',
      demoUnsupported: 'तुमचा ब्राउझर हा व्हिडिओ चालवू शकत नाही.',
    },
  }
);
