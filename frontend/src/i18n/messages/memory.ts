import { defineMessages } from '../core';

/** Client Memory page: reusable per-client preferences across projects. */
export default defineMessages(
  {
    // Header
    title: 'Client Memory',
    helpExplanation:
      'Stores reusable preferences (like preferred frameworks or payment providers) across projects for returning clients—kept separate from temporary project tasks.',
    subtitle:
      'Review reusable preferences from past projects, approve new candidates backed by client quotes, and decide what applies to returning projects without silently overwriting old preferences.',
    scanningNotes: 'Scanning Notes...',
    findCandidates: 'Find Preference Candidates',
    addPreference: 'Add Preference',

    // Memory statuses
    statusSuggested: 'Suggested (Needs Review)',
    statusOutdated: 'Outdated',

    // Categories
    categoryTechnology: 'Technology Stack',
    categoryDesign: 'Design & Accessibility',
    categoryPayments: 'Payments & Billing',
    categorySecurity: 'Security & Compliance',
    categoryWorkflow: 'Workflow',
    categoryTimeline: 'Timeline',
    categoryCommunication: 'Communication',
    categoryOther: 'Other',

    // Toasts & errors
    loadError: 'Unable to load client memory records.',
    extractFound: 'Found {count} new preference candidate(s) awaiting your review.',
    extractNone: 'No new reusable preference candidates found in this project.',
    extractError: 'Could not scan project for preferences.',
    statusUpdated: 'Preference "{title}" marked {status}.',
    updateError: 'Could not update preference.',
    editSaved: 'Client preference updated.',
    editError: 'Unable to save edits.',
    deleted: 'Client memory deleted.',
    deleteError: 'Unable to delete memory.',
    appliedOverride: 'Applied project override ({value}) without overwriting saved general preference.',
    applied: 'Applied "{title}" to {project}.',
    declined: 'Declined "{title}" for this project.',
    decisionError: 'Unable to save preference choice.',
    addSaved: 'Confirmed preference saved to Client Memory.',
    addError: 'Could not save client preference.',

    // Returning client suggestions
    returningTitle: 'Returning Client Suggestions for {project}',
    requiresConfirmation: 'Requires Explicit Confirmation',
    returningDescription:
      "These preferences come from previous projects with {client}. Choose which ones to reuse in this project's Final Brief.",
    decisionApplied: 'Applied to This Project',
    decisionDeclined: 'Not Applied',
    decisionPending: 'Awaiting Confirmation',
    fromSource: 'From: {name}',
    quoteLabel: 'Quote:',
    useOverride: 'Use {override} Here (Keep {saved} Saved)',
    applyPreference: 'Apply Preference',
    declineForProject: 'Decline for Project',

    // Client list
    loadingRecords: 'Loading saved client identities and memories...',
    emptyClientsTitle: 'No client memory profiles yet',
    emptyClientsDescription: 'Create your first project with client notes to start building reusable per-client memory.',
    clientsHeading: 'Clients ({count})',
    projectCountOne: '{count} project',
    projectCountOther: '{count} projects',
    confirmedCount: '{count} confirmed',
    pendingReviewCount: '{count} pending review',

    // Add form
    addFormTitle: 'Add Confirmed Preference for {client}',
    placeholderTitle: 'Title (e.g., Frontend Framework: React)',
    placeholderValue: 'Preference value (e.g., React)',
    placeholderKey: 'Preference key (e.g., frontend_framework)',
    placeholderSummary: 'Short note on when to apply',
    placeholderEvidence: 'Supporting quote from client message or call',
    saveConfirmed: 'Save Confirmed Preference',

    // Memory list
    filterAll: 'All Memories',
    emptyFilterTitle: 'No memories in this view',
    emptyFilterDescription:
      "Click 'Find Preference Candidates' above to scan client notes for reusable preferences, or add one manually.",
    savedOn: 'Saved {date}',
    markOutdated: 'Mark Outdated',
    deleteMemory: 'Delete memory',
    originalMessage: 'Original Client Message:',
  },
  {
    hi: {
      title: 'क्लाइंट मेमोरी',
      helpExplanation:
        'लौटकर आने वाले क्लाइंट्स की दोबारा इस्तेमाल होने वाली पसंद (जैसे पसंदीदा फ़्रेमवर्क या पेमेंट प्रोवाइडर) को सभी प्रोजेक्ट्स के लिए सहेजकर रखती है—अस्थायी प्रोजेक्ट कार्यों से अलग।',
      subtitle:
        'पिछले प्रोजेक्ट्स से मिली दोबारा इस्तेमाल होने वाली पसंद की समीक्षा करें, क्लाइंट के उद्धरणों पर आधारित नए सुझावों को स्वीकृत करें, और तय करें कि लौटकर आए प्रोजेक्ट्स पर क्या लागू हो—पुरानी पसंद को चुपचाप बदले बिना।',
      scanningNotes: 'नोट्स स्कैन हो रहे हैं...',
      findCandidates: 'पसंद के सुझाव खोजें',
      addPreference: 'पसंद जोड़ें',

      statusSuggested: 'सुझाया गया (समीक्षा ज़रूरी)',
      statusOutdated: 'पुराना',

      categoryTechnology: 'टेक्नोलॉजी स्टैक',
      categoryDesign: 'डिज़ाइन और एक्सेसिबिलिटी',
      categoryPayments: 'पेमेंट और बिलिंग',
      categorySecurity: 'सुरक्षा और अनुपालन',
      categoryWorkflow: 'वर्कफ़्लो',
      categoryTimeline: 'समय-सीमा',
      categoryCommunication: 'संवाद',
      categoryOther: 'अन्य',

      loadError: 'क्लाइंट मेमोरी रिकॉर्ड लोड नहीं हो सके।',
      extractFound: 'पसंद के {count} नए सुझाव मिले हैं, जो आपकी समीक्षा का इंतज़ार कर रहे हैं।',
      extractNone: 'इस प्रोजेक्ट में दोबारा इस्तेमाल होने वाली पसंद का कोई नया सुझाव नहीं मिला।',
      extractError: 'प्रोजेक्ट में पसंद स्कैन नहीं की जा सकी।',
      statusUpdated: 'पसंद "{title}" को {status} चिह्नित किया गया।',
      updateError: 'पसंद अपडेट नहीं की जा सकी।',
      editSaved: 'क्लाइंट की पसंद अपडेट कर दी गई।',
      editError: 'बदलाव सहेजे नहीं जा सके।',
      deleted: 'क्लाइंट मेमोरी हटा दी गई।',
      deleteError: 'मेमोरी हटाई नहीं जा सकी।',
      appliedOverride: 'प्रोजेक्ट के लिए अलग मान ({value}) लागू किया गया; सहेजी गई सामान्य पसंद नहीं बदली गई।',
      applied: '"{title}" को {project} पर लागू किया गया।',
      declined: 'इस प्रोजेक्ट के लिए "{title}" अस्वीकार किया गया।',
      decisionError: 'पसंद का चुनाव सहेजा नहीं जा सका।',
      addSaved: 'पुष्ट पसंद क्लाइंट मेमोरी में सहेज ली गई।',
      addError: 'क्लाइंट की पसंद सहेजी नहीं जा सकी।',

      returningTitle: '{project} के लिए लौटकर आए क्लाइंट के सुझाव',
      requiresConfirmation: 'स्पष्ट पुष्टि ज़रूरी',
      returningDescription:
        'ये पसंद {client} के साथ हुए पिछले प्रोजेक्ट्स से ली गई हैं। चुनें कि इस प्रोजेक्ट के फ़ाइनल ब्रीफ़ में किन्हें दोबारा इस्तेमाल करना है।',
      decisionApplied: 'इस प्रोजेक्ट पर लागू',
      decisionDeclined: 'लागू नहीं किया गया',
      decisionPending: 'पुष्टि का इंतज़ार',
      fromSource: 'स्रोत: {name}',
      quoteLabel: 'उद्धरण:',
      useOverride: 'यहाँ {override} इस्तेमाल करें ({saved} सहेजा रहने दें)',
      applyPreference: 'पसंद लागू करें',
      declineForProject: 'इस प्रोजेक्ट के लिए अस्वीकार करें',

      loadingRecords: 'सहेजे गए क्लाइंट और उनकी मेमोरी लोड हो रही है...',
      emptyClientsTitle: 'अभी कोई क्लाइंट मेमोरी प्रोफ़ाइल नहीं है',
      emptyClientsDescription:
        'हर क्लाइंट के लिए दोबारा इस्तेमाल होने वाली मेमोरी बनाना शुरू करने के लिए क्लाइंट नोट्स के साथ अपना पहला प्रोजेक्ट बनाएँ।',
      clientsHeading: 'क्लाइंट ({count})',
      projectCountOne: '{count} प्रोजेक्ट',
      projectCountOther: '{count} प्रोजेक्ट',
      confirmedCount: '{count} पुष्ट',
      pendingReviewCount: '{count} समीक्षा बाकी',

      addFormTitle: '{client} के लिए पुष्ट पसंद जोड़ें',
      placeholderTitle: 'शीर्षक (जैसे, Frontend Framework: React)',
      placeholderValue: 'पसंद का मान (जैसे, React)',
      placeholderKey: 'पसंद की कुंजी (जैसे, frontend_framework)',
      placeholderSummary: 'कब लागू करना है, इस पर छोटा नोट',
      placeholderEvidence: 'क्लाइंट के संदेश या कॉल से सहायक उद्धरण',
      saveConfirmed: 'पुष्ट पसंद सहेजें',

      filterAll: 'सभी मेमोरी',
      emptyFilterTitle: 'इस व्यू में कोई मेमोरी नहीं है',
      emptyFilterDescription:
        'दोबारा इस्तेमाल होने वाली पसंद के लिए क्लाइंट नोट्स स्कैन करने हेतु ऊपर \'पसंद के सुझाव खोजें\' पर क्लिक करें, या खुद एक जोड़ें।',
      savedOn: '{date} को सहेजा गया',
      markOutdated: 'पुराना चिह्नित करें',
      deleteMemory: 'मेमोरी हटाएँ',
      originalMessage: 'क्लाइंट का मूल संदेश:',
    },
    mr: {
      title: 'क्लायंट मेमरी',
      helpExplanation:
        'परत येणाऱ्या क्लायंट्सच्या पुन्हा वापरता येणाऱ्या आवडी (उदा. पसंतीचे फ्रेमवर्क किंवा पेमेंट प्रोव्हायडर) सर्व प्रकल्पांसाठी जतन करते—तात्पुरत्या प्रकल्प कामांपासून वेगळ्या.',
      subtitle:
        'मागील प्रकल्पांमधील पुन्हा वापरता येणाऱ्या आवडींचे पुनरावलोकन करा, क्लायंटच्या अवतरणांवर आधारित नवीन सूचना मंजूर करा आणि परत आलेल्या प्रकल्पांना काय लागू करायचे ते ठरवा—जुन्या आवडी गुपचूप न बदलता.',
      scanningNotes: 'नोट्स स्कॅन होत आहेत...',
      findCandidates: 'आवडींच्या सूचना शोधा',
      addPreference: 'आवड जोडा',

      statusSuggested: 'सुचवलेले (पुनरावलोकन आवश्यक)',
      statusOutdated: 'कालबाह्य',

      categoryTechnology: 'टेक्नॉलॉजी स्टॅक',
      categoryDesign: 'डिझाइन आणि अ‍ॅक्सेसिबिलिटी',
      categoryPayments: 'पेमेंट आणि बिलिंग',
      categorySecurity: 'सुरक्षा आणि अनुपालन',
      categoryWorkflow: 'वर्कफ्लो',
      categoryTimeline: 'कालमर्यादा',
      categoryCommunication: 'संवाद',
      categoryOther: 'इतर',

      loadError: 'क्लायंट मेमरी रेकॉर्ड लोड करता आले नाहीत.',
      extractFound: 'आवडींच्या {count} नवीन सूचना सापडल्या असून त्या तुमच्या पुनरावलोकनाची वाट पाहत आहेत.',
      extractNone: 'या प्रकल्पात पुन्हा वापरता येणाऱ्या आवडींची कोणतीही नवीन सूचना सापडली नाही.',
      extractError: 'प्रकल्पातील आवडी स्कॅन करता आल्या नाहीत.',
      statusUpdated: 'आवड "{title}" ला {status} म्हणून चिन्हांकित केले.',
      updateError: 'आवड अपडेट करता आली नाही.',
      editSaved: 'क्लायंटची आवड अपडेट केली.',
      editError: 'बदल जतन करता आले नाहीत.',
      deleted: 'क्लायंट मेमरी हटवली.',
      deleteError: 'मेमरी हटवता आली नाही.',
      appliedOverride: 'प्रकल्पासाठी वेगळे मूल्य ({value}) लागू केले; जतन केलेली सर्वसाधारण आवड बदलली नाही.',
      applied: '"{title}" हे {project} ला लागू केले.',
      declined: 'या प्रकल्पासाठी "{title}" नाकारले.',
      decisionError: 'आवडीची निवड जतन करता आली नाही.',
      addSaved: 'निश्चित आवड क्लायंट मेमरीमध्ये जतन केली.',
      addError: 'क्लायंटची आवड जतन करता आली नाही.',

      returningTitle: '{project} साठी परत आलेल्या क्लायंटच्या सूचना',
      requiresConfirmation: 'स्पष्ट पुष्टी आवश्यक',
      returningDescription:
        'या आवडी {client} सोबतच्या मागील प्रकल्पांमधून आल्या आहेत. या प्रकल्पाच्या फायनल ब्रीफमध्ये कोणत्या पुन्हा वापरायच्या ते निवडा.',
      decisionApplied: 'या प्रकल्पाला लागू',
      decisionDeclined: 'लागू केले नाही',
      decisionPending: 'पुष्टीची प्रतीक्षा',
      fromSource: 'स्रोत: {name}',
      quoteLabel: 'अवतरण:',
      useOverride: 'येथे {override} वापरा ({saved} जतन राहू द्या)',
      applyPreference: 'आवड लागू करा',
      declineForProject: 'या प्रकल्पासाठी नाकारा',

      loadingRecords: 'जतन केलेले क्लायंट आणि त्यांची मेमरी लोड होत आहे...',
      emptyClientsTitle: 'अजून कोणतीही क्लायंट मेमरी प्रोफाइल नाही',
      emptyClientsDescription:
        'प्रत्येक क्लायंटसाठी पुन्हा वापरता येणारी मेमरी तयार करायला सुरुवात करण्यासाठी क्लायंट नोट्ससह तुमचा पहिला प्रकल्प तयार करा.',
      clientsHeading: 'क्लायंट ({count})',
      projectCountOne: '{count} प्रकल्प',
      projectCountOther: '{count} प्रकल्प',
      confirmedCount: '{count} निश्चित',
      pendingReviewCount: '{count} पुनरावलोकन बाकी',

      addFormTitle: '{client} साठी निश्चित आवड जोडा',
      placeholderTitle: 'शीर्षक (उदा., Frontend Framework: React)',
      placeholderValue: 'आवडीचे मूल्य (उदा., React)',
      placeholderKey: 'आवडीची की (उदा., frontend_framework)',
      placeholderSummary: 'केव्हा लागू करायचे याबद्दल छोटी नोंद',
      placeholderEvidence: 'क्लायंटच्या संदेशातून किंवा कॉलमधून आधारभूत अवतरण',
      saveConfirmed: 'निश्चित आवड जतन करा',

      filterAll: 'सर्व मेमरी',
      emptyFilterTitle: 'या दृश्यात कोणतीही मेमरी नाही',
      emptyFilterDescription:
        'पुन्हा वापरता येणाऱ्या आवडींसाठी क्लायंट नोट्स स्कॅन करण्यासाठी वरील \'आवडींच्या सूचना शोधा\' वर क्लिक करा, किंवा स्वतः एक जोडा.',
      savedOn: '{date} रोजी जतन केले',
      markOutdated: 'कालबाह्य म्हणून चिन्हांकित करा',
      deleteMemory: 'मेमरी हटवा',
      originalMessage: 'क्लायंटचा मूळ संदेश:',
    },
  }
);
