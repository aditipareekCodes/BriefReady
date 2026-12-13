import { defineMessages } from '../core';

/** Vague-Word Decoder page. */
export default defineMessages(
  {
    loadError: 'Unable to load vague terms.',
    scanSuccess: 'Scanned project request for subjective vague wording.',
    scanError: 'Scan failed.',
    clarifiedToast: "Clarified '{term}' and updated requirement evidence.",
    followUpToast: 'Marked as needing further client clarification.',
    saveError: 'Failed to save clarification.',
    emptyDescription:
      'Select a project brief to decode subjective words into measurable requirements.',
    title: 'Vague-Word Decoder',
    helpTerm: 'Measurable Requirements',
    helpExplanation:
      "Detects subjective terms ('modern', 'fast', 'secure', 'simple', 'scalable') in client notes without flagging already-specific metrics, then turns approved choices into traceable requirement updates.",
    subtitle: 'Convert subjective phrases in {project} into concrete, verifiable specifications.',
    scanning: 'Scanning...',
    scanNotes: 'Scan Request Notes',
    detecting: 'Detecting subjective expressions...',
    noTermsTitle: 'No unclarified vague expressions found',
    noTermsHint:
      'Already-specific measurable criteria are preserved automatically. Click Scan Request Notes to re-check.',
    linked: 'Linked: {code}',
    statusClarified: 'Clarified & Approved',
    statusFollowUp: 'Further Clarification Requested',
    statusDetected: 'Needs Measurable Choice',
    originalStatement: 'Original statement:',
    measurableSpec: 'Measurable spec: {target}',
    customPlaceholder: 'Or enter a custom measurable requirement...',
    askFurther: 'Ask Further Clarification',
    approveSave: 'Approve & Save to Brief',
    confirmedSpec: 'Confirmed Specification:',
    approvedBy: '(Approved by {name})',
  },
  {
    hi: {
      loadError: 'अस्पष्ट शब्द लोड नहीं हो सके।',
      scanSuccess: 'प्रोजेक्ट अनुरोध में व्यक्तिपरक अस्पष्ट शब्दों की जाँच पूरी हुई।',
      scanError: 'स्कैन विफल रहा।',
      clarifiedToast: "'{term}' स्पष्ट किया गया और आवश्यकता का साक्ष्य अपडेट हो गया।",
      followUpToast: 'क्लाइंट से और स्पष्टीकरण की ज़रूरत के रूप में मार्क किया गया।',
      saveError: 'स्पष्टीकरण सहेजा नहीं जा सका।',
      emptyDescription:
        'व्यक्तिपरक शब्दों को मापने योग्य आवश्यकताओं में बदलने के लिए कोई प्रोजेक्ट ब्रीफ़ चुनें।',
      title: 'अस्पष्ट-शब्द डिकोडर',
      helpTerm: 'मापने योग्य आवश्यकताएँ',
      helpExplanation:
        "क्लाइंट नोट्स में व्यक्तिपरक शब्दों ('मॉडर्न', 'तेज़', 'सुरक्षित', 'सरल', 'स्केलेबल') को पहचानता है, पहले से स्पष्ट मापदंडों को फ़्लैग नहीं करता, और फिर स्वीकृत विकल्पों को ट्रेस किए जा सकने वाले आवश्यकता अपडेट में बदल देता है।",
      subtitle: '{project} के व्यक्तिपरक वाक्यांशों को ठोस और जाँचे जा सकने वाले विनिर्देशों में बदलें।',
      scanning: 'स्कैन हो रहा है...',
      scanNotes: 'अनुरोध नोट्स स्कैन करें',
      detecting: 'व्यक्तिपरक अभिव्यक्तियाँ खोजी जा रही हैं...',
      noTermsTitle: 'बिना स्पष्टीकरण वाली कोई अस्पष्ट अभिव्यक्ति नहीं मिली',
      noTermsHint:
        'पहले से स्पष्ट और मापने योग्य मानदंड अपने-आप सुरक्षित रहते हैं। दोबारा जाँचने के लिए "अनुरोध नोट्स स्कैन करें" पर क्लिक करें।',
      linked: 'जुड़ा हुआ: {code}',
      statusClarified: 'स्पष्ट और स्वीकृत',
      statusFollowUp: 'और स्पष्टीकरण माँगा गया',
      statusDetected: 'मापने योग्य विकल्प चुनना बाकी',
      originalStatement: 'मूल कथन:',
      measurableSpec: 'मापने योग्य विनिर्देश: {target}',
      customPlaceholder: 'या अपनी खुद की मापने योग्य आवश्यकता लिखें...',
      askFurther: 'और स्पष्टीकरण माँगें',
      approveSave: 'स्वीकृत करें और ब्रीफ़ में सहेजें',
      confirmedSpec: 'पुष्ट विनिर्देश:',
      approvedBy: '({name} द्वारा स्वीकृत)',
    },
    mr: {
      loadError: 'अस्पष्ट शब्द लोड करता आले नाहीत.',
      scanSuccess: 'प्रोजेक्ट विनंतीतील व्यक्तिनिष्ठ अस्पष्ट शब्दांची तपासणी पूर्ण झाली.',
      scanError: 'स्कॅन अयशस्वी झाले.',
      clarifiedToast: "'{term}' स्पष्ट केले आणि आवश्यकतेचा पुरावा अपडेट केला.",
      followUpToast: 'क्लायंटकडून आणखी स्पष्टीकरण आवश्यक म्हणून चिन्हांकित केले.',
      saveError: 'स्पष्टीकरण सेव्ह करता आले नाही.',
      emptyDescription:
        'व्यक्तिनिष्ठ शब्दांचे मोजता येण्याजोग्या आवश्यकतांमध्ये रूपांतर करण्यासाठी प्रोजेक्ट ब्रीफ निवडा.',
      title: 'अस्पष्ट-शब्द डीकोडर',
      helpTerm: 'मोजता येण्याजोग्या आवश्यकता',
      helpExplanation:
        "क्लायंटच्या नोट्समधील व्यक्तिनिष्ठ शब्द ('मॉडर्न', 'जलद', 'सुरक्षित', 'सोपे', 'स्केलेबल') ओळखते, आधीच स्पष्ट असलेले निकष फ्लॅग करत नाही, आणि मंजूर पर्यायांचे ट्रेस करता येण्याजोग्या आवश्यकता अपडेटमध्ये रूपांतर करते.",
      subtitle:
        '{project} मधील व्यक्तिनिष्ठ वाक्प्रचारांचे ठोस, पडताळता येण्याजोग्या तपशिलांमध्ये रूपांतर करा.',
      scanning: 'स्कॅन सुरू आहे...',
      scanNotes: 'विनंती नोट्स स्कॅन करा',
      detecting: 'व्यक्तिनिष्ठ शब्दप्रयोग शोधले जात आहेत...',
      noTermsTitle: 'स्पष्टीकरण बाकी असलेला कोणताही अस्पष्ट शब्दप्रयोग आढळला नाही',
      noTermsHint:
        'आधीच स्पष्ट असलेले मोजता येण्याजोगे निकष आपोआप जपले जातात. पुन्हा तपासण्यासाठी "विनंती नोट्स स्कॅन करा" वर क्लिक करा.',
      linked: 'जोडलेले: {code}',
      statusClarified: 'स्पष्ट आणि मंजूर',
      statusFollowUp: 'आणखी स्पष्टीकरण मागितले',
      statusDetected: 'मोजता येण्याजोगा पर्याय निवडणे बाकी',
      originalStatement: 'मूळ विधान:',
      measurableSpec: 'मोजता येण्याजोगा तपशील: {target}',
      customPlaceholder: 'किंवा तुमची स्वतःची मोजता येण्याजोगी आवश्यकता लिहा...',
      askFurther: 'आणखी स्पष्टीकरण मागा',
      approveSave: 'मंजूर करा आणि ब्रीफमध्ये सेव्ह करा',
      confirmedSpec: 'निश्चित तपशील:',
      approvedBy: '({name} यांनी मंजूर केले)',
    },
  }
);
