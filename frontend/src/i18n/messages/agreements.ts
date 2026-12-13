import { defineMessages } from '../core';

/** Digital Fingerprint (SHA-256 agreement versions) + auto-acceptance tests page. */
export default defineMessages(
  {
    // Version statuses
    statusMutuallyApproved: 'Mutually Approved',
    statusSuperseded: 'Superseded',
    statusPendingApproval: 'Pending Approval',

    // Defaults & toasts
    defaultChangeNote: 'Agreed scope snapshot for approval',
    fallbackChangeNote: 'Agreement snapshot created for approval',
    loadFailed: 'Unable to load agreement records.',
    createdToast: 'Created Agreement v{version} with a new SHA-256 fingerprint.',
    createFailed: 'Failed to create agreement version.',
    copiedToast: 'Copied SHA-256 fingerprint for v{version}.',
    copyFailed: 'Unable to copy automatically. Select and copy the fingerprint manually.',
    verifiedToast: 'Version v{version} verified: Agreement Unchanged.',
    modifiedToast: 'Version v{version} warning: Agreement Modified!',
    verifyFailed: 'Integrity verification failed.',
    approvalRecorded: 'Freelancer approval recorded for v{version}.',
    approvalFailed: 'Failed to record approval.',
    testsUpdated: 'Acceptance tests updated from project requirements.',
    testsGenerateFailed: 'Failed to generate acceptance tests.',
    testStatusUpdateFailed: 'Could not update test status.',

    // Empty / header
    noProjectDescription: 'Select a project brief to create and verify its SHA-256 Digital Fingerprint.',
    pageTitle: 'Digital Fingerprint',
    helpTerm: 'SHA-256 Digital Fingerprint',
    helpExplanation:
      'Creates a unique SHA-256 fingerprint from the saved project agreement snapshot so you can verify whether content changed. SHA-256 checks data integrity only; it is not legal notarization or proof of identity.',
    pageSubtitle: 'Create and verify a unique digital identity for your project agreement.',
    cancelNewVersion: 'Cancel New Version',
    newVersion: 'New Version',
    loadingRecords: 'Loading agreement fingerprint and version history...',

    // First version
    emptyTitle: 'No Digital Fingerprint Created Yet',
    emptyBody:
      'Create version 1 for {name} to lock the current agreement snapshot and compute its SHA-256 digital fingerprint.',
    notePlaceholder: 'Short version note (e.g., Initial agreed MVP scope)',
    noteAriaLabel: 'Agreement version note',
    generateFirst: 'Generate Digital Fingerprint (v1)',

    // New version form
    createVersionTitle: 'Create Version v{version}',
    historyPreserved: 'Previous approved versions stay preserved in history.',
    newNotePlaceholder: 'Describe what changed in this agreement version',
    newNoteAriaLabel: 'New agreement version note',
    saveNewVersion: 'Save New Version',

    // Agreement card
    projectName: 'Project Name',
    agreementVersion: 'Agreement Version',
    creationDate: 'Creation Date',
    agreementStatus: 'Agreement Status',

    // Fingerprint hero
    fingerprintEyebrow: 'SHA-256 Digital Fingerprint · v{version}',
    uniqueIdentity: 'Unique Agreement Identity',
    copiedFingerprint: 'Copied Fingerprint',
    copyFingerprint: 'Copy Fingerprint',
    smallChangeNote: 'Even a small change in agreement content produces a completely different fingerprint.',
    integrityDisclaimer:
      'SHA-256 verifies whether stored agreement data is unchanged; it is not legal notarization or proof of identity.',

    // Verify integrity
    verifyIntegrity: 'Verify Integrity',
    verifyDescription:
      'Recalculate the SHA-256 hash from the saved agreement snapshot and compare it with the original fingerprint.',
    agreementUnchanged: 'Agreement Unchanged',
    agreementModified: 'Agreement Modified',
    checkedAt: 'Checked {date}',
    originalFingerprint: 'Original Fingerprint',
    recalculatedFingerprint: 'Recalculated Fingerprint',
    notCheckedYet: 'Not checked yet for v{version}. Click {action} to compute and compare the SHA-256 hash now.',

    // Approvals
    approvalStatusTitle: 'Approval Status · v{version}',
    approvalDescription:
      'Both freelancer and client approvals are recorded with timestamps against this exact fingerprint.',
    approveAsFreelancer: 'Approve as Freelancer',
    freelancerApproval: 'Freelancer Approval',
    clientApproval: 'Client Approval',
    approvedOn: 'Approved on {date}',
    awaitingYourApproval: 'Awaiting your approval',
    pendingClientConfirmation: 'Pending client confirmation via Client Portal',

    // Version history
    versionHistory: 'Version History ({count})',
    versionHistoryDescription:
      'Any change creates a new version. Previously approved versions remain locked and never overwritten.',
    selected: 'Selected',

    // Acceptance tests
    acceptanceTests: 'Auto-Acceptance Tests ({count})',
    humanVerifiedCount: '{verified}/{total} Human Verified',
    hideTests: 'Hide Tests',
    showTests: 'Show Tests',
    testsDescription: 'Given / When / Then checks generated from project requirements for human review.',
    regenerateTests: 'Regenerate Acceptance Tests',
    noTests:
      'No acceptance tests generated yet for this project. Click {action} to create them from your requirements.',
    testStatusVerified: 'Human Verified',
    testStatusNeedsClarification: 'Needs Clarification',
    testStatusReady: 'Ready for Verification',
    verified: 'Verified',
    markHumanVerified: 'Mark Human Verified',
    given: 'Given',
    when: 'When',
    then: 'Then',
  },
  {
    hi: {
      statusMutuallyApproved: 'दोनों पक्षों द्वारा स्वीकृत',
      statusSuperseded: 'नए संस्करण से बदला गया',
      statusPendingApproval: 'स्वीकृति लंबित',

      defaultChangeNote: 'स्वीकृति के लिए तय किए गए स्कोप का स्नैपशॉट',
      fallbackChangeNote: 'स्वीकृति के लिए बनाया गया अनुबंध स्नैपशॉट',
      loadFailed: 'अनुबंध रिकॉर्ड लोड नहीं हो सके।',
      createdToast: 'नए SHA-256 फ़िंगरप्रिंट के साथ अनुबंध v{version} बनाया गया।',
      createFailed: 'अनुबंध संस्करण नहीं बनाया जा सका।',
      copiedToast: 'v{version} का SHA-256 फ़िंगरप्रिंट कॉपी हो गया।',
      copyFailed: 'अपने-आप कॉपी नहीं हो सका। फ़िंगरप्रिंट को चुनकर खुद कॉपी करें।',
      verifiedToast: 'संस्करण v{version} सत्यापित: अनुबंध में कोई बदलाव नहीं।',
      modifiedToast: 'संस्करण v{version} चेतावनी: अनुबंध में बदलाव हुआ है!',
      verifyFailed: 'अखंडता की जाँच विफल रही।',
      approvalRecorded: 'v{version} के लिए फ़्रीलांसर की स्वीकृति दर्ज हो गई।',
      approvalFailed: 'स्वीकृति दर्ज नहीं की जा सकी।',
      testsUpdated: 'प्रोजेक्ट की आवश्यकताओं के आधार पर एक्सेप्टेंस टेस्ट अपडेट हो गए।',
      testsGenerateFailed: 'एक्सेप्टेंस टेस्ट तैयार नहीं किए जा सके।',
      testStatusUpdateFailed: 'टेस्ट की स्थिति अपडेट नहीं हो सकी।',

      noProjectDescription: 'SHA-256 डिजिटल फ़िंगरप्रिंट बनाने और सत्यापित करने के लिए कोई प्रोजेक्ट ब्रीफ़ चुनें।',
      pageTitle: 'डिजिटल फ़िंगरप्रिंट',
      helpTerm: 'SHA-256 डिजिटल फ़िंगरप्रिंट',
      helpExplanation:
        'सहेजे गए प्रोजेक्ट अनुबंध स्नैपशॉट से एक अनोखा SHA-256 फ़िंगरप्रिंट बनाता है, ताकि आप जाँच सकें कि सामग्री बदली है या नहीं। SHA-256 सिर्फ़ डेटा की अखंडता जाँचता है; यह कानूनी नोटरीकरण या पहचान का प्रमाण नहीं है।',
      pageSubtitle: 'अपने प्रोजेक्ट अनुबंध के लिए एक अनोखी डिजिटल पहचान बनाएँ और सत्यापित करें।',
      cancelNewVersion: 'नया संस्करण रद्द करें',
      newVersion: 'नया संस्करण',
      loadingRecords: 'अनुबंध फ़िंगरप्रिंट और संस्करण इतिहास लोड हो रहा है...',

      emptyTitle: 'अभी तक कोई डिजिटल फ़िंगरप्रिंट नहीं बना है',
      emptyBody:
        'मौजूदा अनुबंध स्नैपशॉट को लॉक करने और उसका SHA-256 डिजिटल फ़िंगरप्रिंट बनाने के लिए {name} का संस्करण 1 बनाएँ।',
      notePlaceholder: 'संस्करण के बारे में छोटा नोट (जैसे, शुरुआती तय MVP स्कोप)',
      noteAriaLabel: 'अनुबंध संस्करण नोट',
      generateFirst: 'डिजिटल फ़िंगरप्रिंट बनाएँ (v1)',

      createVersionTitle: 'संस्करण v{version} बनाएँ',
      historyPreserved: 'पहले स्वीकृत संस्करण इतिहास में सुरक्षित रहते हैं।',
      newNotePlaceholder: 'बताएँ कि इस अनुबंध संस्करण में क्या बदला है',
      newNoteAriaLabel: 'नए अनुबंध संस्करण का नोट',
      saveNewVersion: 'नया संस्करण सहेजें',

      projectName: 'प्रोजेक्ट का नाम',
      agreementVersion: 'अनुबंध संस्करण',
      creationDate: 'बनाने की तारीख',
      agreementStatus: 'अनुबंध की स्थिति',

      fingerprintEyebrow: 'SHA-256 डिजिटल फ़िंगरप्रिंट · v{version}',
      uniqueIdentity: 'अनुबंध की अनोखी पहचान',
      copiedFingerprint: 'फ़िंगरप्रिंट कॉपी हो गया',
      copyFingerprint: 'फ़िंगरप्रिंट कॉपी करें',
      smallChangeNote: 'अनुबंध की सामग्री में छोटा-सा बदलाव भी बिल्कुल अलग फ़िंगरप्रिंट बना देता है।',
      integrityDisclaimer:
        'SHA-256 यह जाँचता है कि सहेजा गया अनुबंध डेटा बदला नहीं है; यह कानूनी नोटरीकरण या पहचान का प्रमाण नहीं है।',

      verifyIntegrity: 'अखंडता सत्यापित करें',
      verifyDescription:
        'सहेजे गए अनुबंध स्नैपशॉट से SHA-256 हैश दोबारा निकालें और उसकी तुलना मूल फ़िंगरप्रिंट से करें।',
      agreementUnchanged: 'अनुबंध में कोई बदलाव नहीं',
      agreementModified: 'अनुबंध में बदलाव हुआ है',
      checkedAt: '{date} को जाँचा गया',
      originalFingerprint: 'मूल फ़िंगरप्रिंट',
      recalculatedFingerprint: 'दोबारा निकाला गया फ़िंगरप्रिंट',
      notCheckedYet: 'v{version} की अभी जाँच नहीं हुई है। SHA-256 हैश अभी निकालकर तुलना करने के लिए {action} पर क्लिक करें।',

      approvalStatusTitle: 'स्वीकृति की स्थिति · v{version}',
      approvalDescription:
        'फ़्रीलांसर और क्लाइंट, दोनों की स्वीकृतियाँ इसी फ़िंगरप्रिंट के साथ समय सहित दर्ज की जाती हैं।',
      approveAsFreelancer: 'फ़्रीलांसर के रूप में स्वीकृत करें',
      freelancerApproval: 'फ़्रीलांसर की स्वीकृति',
      clientApproval: 'क्लाइंट की स्वीकृति',
      approvedOn: '{date} को स्वीकृत',
      awaitingYourApproval: 'आपकी स्वीकृति का इंतज़ार है',
      pendingClientConfirmation: 'क्लाइंट पोर्टल के ज़रिए क्लाइंट की पुष्टि लंबित है',

      versionHistory: 'संस्करण इतिहास ({count})',
      versionHistoryDescription:
        'हर बदलाव से नया संस्करण बनता है। पहले स्वीकृत संस्करण लॉक रहते हैं और कभी ओवरराइट नहीं होते।',
      selected: 'चुना गया',

      acceptanceTests: 'ऑटो-एक्सेप्टेंस टेस्ट ({count})',
      humanVerifiedCount: '{verified}/{total} व्यक्ति द्वारा सत्यापित',
      hideTests: 'टेस्ट छिपाएँ',
      showTests: 'टेस्ट दिखाएँ',
      testsDescription: 'मानवीय समीक्षा के लिए प्रोजेक्ट की आवश्यकताओं से बनाई गई Given / When / Then जाँचें।',
      regenerateTests: 'एक्सेप्टेंस टेस्ट दोबारा बनाएँ',
      noTests:
        'इस प्रोजेक्ट के लिए अभी तक कोई एक्सेप्टेंस टेस्ट नहीं बना है। अपनी आवश्यकताओं से इन्हें बनाने के लिए {action} पर क्लिक करें।',
      testStatusVerified: 'व्यक्ति द्वारा सत्यापित',
      testStatusNeedsClarification: 'स्पष्टीकरण ज़रूरी',
      testStatusReady: 'सत्यापन के लिए तैयार',
      verified: 'सत्यापित',
      markHumanVerified: 'सत्यापित के रूप में चिह्नित करें',
      given: 'दिया गया',
      when: 'जब',
      then: 'तब',
    },
    mr: {
      statusMutuallyApproved: 'दोन्ही पक्षांनी मंजूर',
      statusSuperseded: 'नवीन आवृत्तीने बदलले',
      statusPendingApproval: 'मंजुरी प्रलंबित',

      defaultChangeNote: 'मंजुरीसाठी ठरलेल्या स्कोपचा स्नॅपशॉट',
      fallbackChangeNote: 'मंजुरीसाठी तयार केलेला करार स्नॅपशॉट',
      loadFailed: 'कराराच्या नोंदी लोड करता आल्या नाहीत.',
      createdToast: 'नवीन SHA-256 फिंगरप्रिंटसह करार v{version} तयार केला.',
      createFailed: 'कराराची आवृत्ती तयार करता आली नाही.',
      copiedToast: 'v{version} चा SHA-256 फिंगरप्रिंट कॉपी झाला.',
      copyFailed: 'आपोआप कॉपी करता आले नाही. फिंगरप्रिंट निवडून स्वतः कॉपी करा.',
      verifiedToast: 'आवृत्ती v{version} पडताळली: करारात कोणताही बदल नाही.',
      modifiedToast: 'आवृत्ती v{version} इशारा: करारात बदल झाला आहे!',
      verifyFailed: 'अखंडतेची पडताळणी अयशस्वी झाली.',
      approvalRecorded: 'v{version} साठी फ्रीलान्सरची मंजुरी नोंदवली.',
      approvalFailed: 'मंजुरी नोंदवता आली नाही.',
      testsUpdated: 'प्रकल्पाच्या आवश्यकतांनुसार स्वीकृती चाचण्या अपडेट झाल्या.',
      testsGenerateFailed: 'स्वीकृती चाचण्या तयार करता आल्या नाहीत.',
      testStatusUpdateFailed: 'चाचणीची स्थिती अपडेट करता आली नाही.',

      noProjectDescription: 'SHA-256 डिजिटल फिंगरप्रिंट तयार करण्यासाठी आणि पडताळण्यासाठी प्रकल्प ब्रीफ निवडा.',
      pageTitle: 'डिजिटल फिंगरप्रिंट',
      helpTerm: 'SHA-256 डिजिटल फिंगरप्रिंट',
      helpExplanation:
        'जतन केलेल्या प्रकल्प कराराच्या स्नॅपशॉटवरून एक अद्वितीय SHA-256 फिंगरप्रिंट तयार करते, जेणेकरून मजकूर बदलला आहे का ते तुम्ही तपासू शकता. SHA-256 फक्त डेटाची अखंडता तपासते; ते कायदेशीर नोटरीकरण किंवा ओळखीचा पुरावा नाही.',
      pageSubtitle: 'तुमच्या प्रकल्प करारासाठी एक अद्वितीय डिजिटल ओळख तयार करा आणि पडताळा.',
      cancelNewVersion: 'नवीन आवृत्ती रद्द करा',
      newVersion: 'नवीन आवृत्ती',
      loadingRecords: 'करार फिंगरप्रिंट आणि आवृत्ती इतिहास लोड होत आहे...',

      emptyTitle: 'अजून कोणताही डिजिटल फिंगरप्रिंट तयार केलेला नाही',
      emptyBody:
        'सध्याचा करार स्नॅपशॉट लॉक करण्यासाठी आणि त्याचा SHA-256 डिजिटल फिंगरप्रिंट काढण्यासाठी {name} ची आवृत्ती 1 तयार करा.',
      notePlaceholder: 'आवृत्तीबद्दल छोटी टीप (उदा. सुरुवातीचा ठरलेला MVP स्कोप)',
      noteAriaLabel: 'करार आवृत्ती टीप',
      generateFirst: 'डिजिटल फिंगरप्रिंट तयार करा (v1)',

      createVersionTitle: 'आवृत्ती v{version} तयार करा',
      historyPreserved: 'आधी मंजूर झालेल्या आवृत्त्या इतिहासात सुरक्षित राहतात.',
      newNotePlaceholder: 'या करार आवृत्तीत काय बदलले ते लिहा',
      newNoteAriaLabel: 'नवीन करार आवृत्तीची टीप',
      saveNewVersion: 'नवीन आवृत्ती जतन करा',

      projectName: 'प्रकल्पाचे नाव',
      agreementVersion: 'करार आवृत्ती',
      creationDate: 'तयार केल्याची तारीख',
      agreementStatus: 'कराराची स्थिती',

      fingerprintEyebrow: 'SHA-256 डिजिटल फिंगरप्रिंट · v{version}',
      uniqueIdentity: 'कराराची अद्वितीय ओळख',
      copiedFingerprint: 'फिंगरप्रिंट कॉपी झाला',
      copyFingerprint: 'फिंगरप्रिंट कॉपी करा',
      smallChangeNote: 'कराराच्या मजकुरात अगदी छोटा बदल झाला तरी पूर्णपणे वेगळा फिंगरप्रिंट तयार होतो.',
      integrityDisclaimer:
        'जतन केलेला करार डेटा बदललेला नाही ना, हे SHA-256 तपासते; ते कायदेशीर नोटरीकरण किंवा ओळखीचा पुरावा नाही.',

      verifyIntegrity: 'अखंडता पडताळा',
      verifyDescription:
        'जतन केलेल्या करार स्नॅपशॉटवरून SHA-256 हॅश पुन्हा काढा आणि मूळ फिंगरप्रिंटशी त्याची तुलना करा.',
      agreementUnchanged: 'करारात कोणताही बदल नाही',
      agreementModified: 'करारात बदल झाला आहे',
      checkedAt: '{date} रोजी तपासले',
      originalFingerprint: 'मूळ फिंगरप्रिंट',
      recalculatedFingerprint: 'पुन्हा काढलेला फिंगरप्रिंट',
      notCheckedYet: 'v{version} अजून तपासलेली नाही. SHA-256 हॅश आत्ता काढून तुलना करण्यासाठी {action} वर क्लिक करा.',

      approvalStatusTitle: 'मंजुरीची स्थिती · v{version}',
      approvalDescription:
        'फ्रीलान्सर आणि क्लायंट या दोघांच्या मंजुरी याच फिंगरप्रिंटसह वेळेसह नोंदवल्या जातात.',
      approveAsFreelancer: 'फ्रीलान्सर म्हणून मंजूर करा',
      freelancerApproval: 'फ्रीलान्सरची मंजुरी',
      clientApproval: 'क्लायंटची मंजुरी',
      approvedOn: '{date} रोजी मंजूर',
      awaitingYourApproval: 'तुमच्या मंजुरीची प्रतीक्षा आहे',
      pendingClientConfirmation: 'क्लायंट पोर्टलद्वारे क्लायंटची पुष्टी प्रलंबित आहे',

      versionHistory: 'आवृत्ती इतिहास ({count})',
      versionHistoryDescription:
        'प्रत्येक बदलामुळे नवीन आवृत्ती तयार होते. आधी मंजूर झालेल्या आवृत्त्या लॉक राहतात आणि कधीही ओव्हरराइट होत नाहीत.',
      selected: 'निवडलेली',

      acceptanceTests: 'ऑटो-स्वीकृती चाचण्या ({count})',
      humanVerifiedCount: '{verified}/{total} व्यक्तीने पडताळलेल्या',
      hideTests: 'चाचण्या लपवा',
      showTests: 'चाचण्या दाखवा',
      testsDescription: 'मानवी पुनरावलोकनासाठी प्रकल्पाच्या आवश्यकतांवरून तयार केलेल्या Given / When / Then तपासण्या.',
      regenerateTests: 'स्वीकृती चाचण्या पुन्हा तयार करा',
      noTests:
        'या प्रकल्पासाठी अजून कोणत्याही स्वीकृती चाचण्या तयार झालेल्या नाहीत. तुमच्या आवश्यकतांवरून त्या तयार करण्यासाठी {action} वर क्लिक करा.',
      testStatusVerified: 'व्यक्तीने पडताळलेली',
      testStatusNeedsClarification: 'स्पष्टीकरण आवश्यक',
      testStatusReady: 'पडताळणीसाठी तयार',
      verified: 'पडताळलेली',
      markHumanVerified: 'पडताळलेली म्हणून चिन्हांकित करा',
      given: 'दिलेले',
      when: 'जेव्हा',
      then: 'तेव्हा',
    },
  }
);
