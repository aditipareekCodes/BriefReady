import { defineMessages } from '../core';

/** Scope Priorities (scope negotiator) board. */
export default defineMessages(
  {
    title: 'Scope Priorities',
    help:
      'Group each requirement into Essential, Important, Nice to Have, or Needs Discussion so everyone agrees what ships first.',
    subtitle:
      'Organize project features by priority and keep unconfirmed items in Needs Discussion until your client answers.',
    totalRequirements: '{count} total requirements',
    bucketEssential: 'Essential',
    bucketEssentialHint: 'Required for the main launch',
    bucketImportant: 'Important',
    bucketImportantHint: 'Include if timeline and budget fit',
    bucketNiceToHave: 'Nice to Have',
    bucketNiceToHaveHint: 'Optional features for a later phase',
    bucketNeedsDiscussion: 'Needs Discussion',
    bucketNeedsDiscussionHint: 'Waiting on client confirmation first',
    emptyBucket: 'No requirements in {bucket}.',
    moveLabel: 'Move {title} to bucket',
    moveTo: 'Move to: {bucket}',
  },
  {
    hi: {
      title: 'स्कोप प्राथमिकताएँ',
      help:
        'हर आवश्यकता को अनिवार्य, महत्वपूर्ण, हो तो अच्छा या चर्चा ज़रूरी में रखें, ताकि सब इस पर सहमत हों कि पहले क्या डिलीवर होगा।',
      subtitle:
        'प्रोजेक्ट की सुविधाओं को प्राथमिकता के अनुसार व्यवस्थित करें और अपुष्ट आइटम क्लाइंट का जवाब आने तक "चर्चा ज़रूरी" में रखें।',
      totalRequirements: 'कुल {count} आवश्यकताएँ',
      bucketEssential: 'अनिवार्य',
      bucketEssentialHint: 'मुख्य लॉन्च के लिए ज़रूरी',
      bucketImportant: 'महत्वपूर्ण',
      bucketImportantHint: 'समय-सीमा और बजट अनुमति दें तो शामिल करें',
      bucketNiceToHave: 'हो तो अच्छा',
      bucketNiceToHaveHint: 'बाद के चरण के लिए वैकल्पिक सुविधाएँ',
      bucketNeedsDiscussion: 'चर्चा ज़रूरी',
      bucketNeedsDiscussionHint: 'पहले क्लाइंट की पुष्टि का इंतज़ार',
      emptyBucket: '{bucket} में कोई आवश्यकता नहीं है।',
      moveLabel: '{title} को दूसरी श्रेणी में ले जाएँ',
      moveTo: 'यहाँ ले जाएँ: {bucket}',
    },
    mr: {
      title: 'स्कोप प्राधान्यक्रम',
      help:
        'प्रत्येक आवश्यकता अत्यावश्यक, महत्त्वाचे, असल्यास उत्तम किंवा चर्चा आवश्यक यांपैकी एका गटात ठेवा, म्हणजे आधी काय दिले जाईल यावर सर्वांचे एकमत होईल.',
      subtitle:
        'प्रकल्पातील फीचर्स प्राधान्यानुसार मांडा आणि क्लायंटचे उत्तर येईपर्यंत अनिश्चित आयटम "चर्चा आवश्यक" मध्ये ठेवा.',
      totalRequirements: 'एकूण {count} आवश्यकता',
      bucketEssential: 'अत्यावश्यक',
      bucketEssentialHint: 'मुख्य लाँचसाठी आवश्यक',
      bucketImportant: 'महत्त्वाचे',
      bucketImportantHint: 'वेळ आणि बजेट जुळल्यास समाविष्ट करा',
      bucketNiceToHave: 'असल्यास उत्तम',
      bucketNiceToHaveHint: 'पुढच्या टप्प्यासाठी ऐच्छिक फीचर्स',
      bucketNeedsDiscussion: 'चर्चा आवश्यक',
      bucketNeedsDiscussionHint: 'आधी क्लायंटच्या पुष्टीची प्रतीक्षा',
      emptyBucket: '{bucket} मध्ये कोणतीही आवश्यकता नाही.',
      moveLabel: '{title} दुसऱ्या गटात हलवा',
      moveTo: 'येथे हलवा: {bucket}',
    },
  }
);
