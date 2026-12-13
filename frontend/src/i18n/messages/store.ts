import { defineMessages } from '../core';

/** Toasts and error fallbacks raised by the workspace brief store (useBriefStore). */
export default defineMessages(
  {
    connectingBackend: 'Connecting to BriefReady FastAPI backend...',
    backendOfflineWithReason: '{reason} Running in local browser fallback.',
    backendOffline: 'FastAPI backend offline. Running in local browser fallback.',

    settingsSaved: 'Workspace settings saved.',
    settingsSaveFailed: 'Unable to save settings.',
    offlineLocalSave: '{message} (offline local save)',
    saveFailed: 'Failed to save changes.',

    projectOrganized: 'Project "{name}" organized ({count} requirements found).',
    enhancedAssistantUnavailable:
      'Enhanced assistant could not be reached right now. Please switch to Automatic mode or try again.',
    analyzedOffline:
      'Analyzed "{name}" using offline fallback. Changes are saved locally until your connection returns.',
    analyzeFailed: 'Unable to analyze this project. Check your notes and try again.',

    projectDetailsUpdated: 'Project details updated.',
    deleteBriefFailed: 'Failed to delete brief.',
    briefRemoved: 'Project brief removed.',
    requirementAdded: 'Requirement added.',
    requirementUpdated: 'Requirement updated.',
    requirementRemoved: 'Requirement removed.',
    riskStatusUpdated: 'Contradiction / risk status updated.',
    decisionResolved: 'Decision marked as resolved.',
    decisionReopened: 'Decision reopened.',
    decisionDeferred: 'Decision deferred to Phase 2.',
    clientResponseRecorded: 'Client response recorded.',
    questionMarkedSent: 'Question marked as sent.',
    clientQuestionAdded: 'Client question added.',

    scopeComparisonGenerated: 'Scope comparison generated for "{title}".',
    scopeComparisonOffline: 'Scope comparison generated offline for "{title}".',
    scopeComparisonFailed: 'Scope comparison failed.',
    scenarioMarked: 'Scenario marked as {status}.',
    scenarioStatusProposed: 'proposed',
    scenarioStatusAccepted: 'accepted',
    scenarioStatusRejected: 'rejected',

    finalBriefSaved: 'Final Project Brief saved.',
    finalBriefRegenerated: 'Final Project Brief regenerated from latest requirements.',
    sampleProjectsLoaded: 'Sample projects loaded into your workspace.',
    sampleProjectsFailed: 'Could not load sample projects. Please try again.',
  },
  {
    hi: {
      connectingBackend: 'BriefReady FastAPI बैकएंड से कनेक्ट हो रहा है...',
      backendOfflineWithReason: '{reason} लोकल ब्राउज़र फ़ॉलबैक में चल रहा है।',
      backendOffline: 'FastAPI बैकएंड ऑफ़लाइन है। लोकल ब्राउज़र फ़ॉलबैक में चल रहा है।',

      settingsSaved: 'वर्कस्पेस सेटिंग्स सहेज ली गईं।',
      settingsSaveFailed: 'सेटिंग्स सहेजी नहीं जा सकीं।',
      offlineLocalSave: '{message} (ऑफ़लाइन, डिवाइस पर सहेजा गया)',
      saveFailed: 'बदलाव सहेजे नहीं जा सके।',

      projectOrganized: 'प्रोजेक्ट "{name}" व्यवस्थित हो गया ({count} आवश्यकताएँ मिलीं)।',
      enhancedAssistantUnavailable:
        'उन्नत असिस्टेंट से अभी संपर्क नहीं हो सका। कृपया ऑटोमैटिक मोड पर जाएँ या फिर से कोशिश करें।',
      analyzedOffline:
        '"{name}" का विश्लेषण ऑफ़लाइन फ़ॉलबैक से किया गया। कनेक्शन लौटने तक बदलाव डिवाइस पर ही सहेजे जाएँगे।',
      analyzeFailed: 'इस प्रोजेक्ट का विश्लेषण नहीं हो सका। अपने नोट्स जाँचें और फिर से कोशिश करें।',

      projectDetailsUpdated: 'प्रोजेक्ट का विवरण अपडेट हो गया।',
      deleteBriefFailed: 'ब्रीफ़ हटाया नहीं जा सका।',
      briefRemoved: 'प्रोजेक्ट ब्रीफ़ हटा दिया गया।',
      requirementAdded: 'आवश्यकता जोड़ दी गई।',
      requirementUpdated: 'आवश्यकता अपडेट हो गई।',
      requirementRemoved: 'आवश्यकता हटा दी गई।',
      riskStatusUpdated: 'विरोधाभास / जोखिम की स्थिति अपडेट हो गई।',
      decisionResolved: 'निर्णय को सुलझा हुआ चिह्नित किया गया।',
      decisionReopened: 'निर्णय फिर से खोला गया।',
      decisionDeferred: 'निर्णय को फ़ेज़ 2 तक टाल दिया गया।',
      clientResponseRecorded: 'क्लाइंट का जवाब दर्ज हो गया।',
      questionMarkedSent: 'प्रश्न को भेजा गया चिह्नित किया गया।',
      clientQuestionAdded: 'क्लाइंट के लिए प्रश्न जोड़ दिया गया।',

      scopeComparisonGenerated: '"{title}" के लिए स्कोप तुलना तैयार हो गई।',
      scopeComparisonOffline: '"{title}" के लिए स्कोप तुलना ऑफ़लाइन तैयार की गई।',
      scopeComparisonFailed: 'स्कोप तुलना विफल रही।',
      scenarioMarked: 'परिदृश्य को {status} चिह्नित किया गया।',
      scenarioStatusProposed: 'प्रस्तावित',
      scenarioStatusAccepted: 'स्वीकृत',
      scenarioStatusRejected: 'अस्वीकृत',

      finalBriefSaved: 'अंतिम प्रोजेक्ट ब्रीफ़ सहेज लिया गया।',
      finalBriefRegenerated: 'नवीनतम आवश्यकताओं से अंतिम प्रोजेक्ट ब्रीफ़ फिर से तैयार किया गया।',
      sampleProjectsLoaded: 'सैंपल प्रोजेक्ट आपके वर्कस्पेस में लोड हो गए।',
      sampleProjectsFailed: 'सैंपल प्रोजेक्ट लोड नहीं हो सके। कृपया फिर से कोशिश करें।',
    },
    mr: {
      connectingBackend: 'BriefReady FastAPI बॅकएंडशी कनेक्ट होत आहे...',
      backendOfflineWithReason: '{reason} लोकल ब्राउझर फॉलबॅकवर चालू आहे.',
      backendOffline: 'FastAPI बॅकएंड ऑफलाइन आहे. लोकल ब्राउझर फॉलबॅकवर चालू आहे.',

      settingsSaved: 'वर्कस्पेस सेटिंग्ज जतन झाल्या.',
      settingsSaveFailed: 'सेटिंग्ज जतन करता आल्या नाहीत.',
      offlineLocalSave: '{message} (ऑफलाइन, डिव्हाइसवर जतन केले)',
      saveFailed: 'बदल जतन करता आले नाहीत.',

      projectOrganized: 'प्रकल्प "{name}" व्यवस्थित केला ({count} आवश्यकता सापडल्या).',
      enhancedAssistantUnavailable:
        'प्रगत असिस्टंटशी आत्ता संपर्क होऊ शकला नाही. कृपया ऑटोमॅटिक मोड निवडा किंवा पुन्हा प्रयत्न करा.',
      analyzedOffline:
        '"{name}" चे विश्लेषण ऑफलाइन फॉलबॅक वापरून केले. कनेक्शन परत येईपर्यंत बदल डिव्हाइसवरच जतन केले जातील.',
      analyzeFailed: 'या प्रकल्पाचे विश्लेषण करता आले नाही. तुमच्या नोट्स तपासा आणि पुन्हा प्रयत्न करा.',

      projectDetailsUpdated: 'प्रकल्पाचा तपशील अपडेट झाला.',
      deleteBriefFailed: 'ब्रीफ हटवता आला नाही.',
      briefRemoved: 'प्रकल्प ब्रीफ काढून टाकला.',
      requirementAdded: 'आवश्यकता जोडली.',
      requirementUpdated: 'आवश्यकता अपडेट झाली.',
      requirementRemoved: 'आवश्यकता काढून टाकली.',
      riskStatusUpdated: 'विरोधाभास / जोखमीची स्थिती अपडेट झाली.',
      decisionResolved: 'निर्णय सोडवला म्हणून नोंदवला.',
      decisionReopened: 'निर्णय पुन्हा खुला केला.',
      decisionDeferred: 'निर्णय टप्पा 2 पर्यंत पुढे ढकलला.',
      clientResponseRecorded: 'क्लायंटचे उत्तर नोंदवले.',
      questionMarkedSent: 'प्रश्न पाठवला म्हणून नोंदवला.',
      clientQuestionAdded: 'क्लायंटसाठी प्रश्न जोडला.',

      scopeComparisonGenerated: '"{title}" साठी स्कोप तुलना तयार झाली.',
      scopeComparisonOffline: '"{title}" साठी स्कोप तुलना ऑफलाइन तयार केली.',
      scopeComparisonFailed: 'स्कोप तुलना अयशस्वी झाली.',
      scenarioMarked: 'परिस्थिती {status} म्हणून नोंदवली.',
      scenarioStatusProposed: 'प्रस्तावित',
      scenarioStatusAccepted: 'स्वीकारलेली',
      scenarioStatusRejected: 'नाकारलेली',

      finalBriefSaved: 'अंतिम प्रकल्प ब्रीफ जतन झाला.',
      finalBriefRegenerated: 'नवीनतम आवश्यकतांवरून अंतिम प्रकल्प ब्रीफ पुन्हा तयार केला.',
      sampleProjectsLoaded: 'नमुना प्रकल्प तुमच्या वर्कस्पेसमध्ये लोड झाले.',
      sampleProjectsFailed: 'नमुना प्रकल्प लोड करता आले नाहीत. कृपया पुन्हा प्रयत्न करा.',
    },
  }
);
