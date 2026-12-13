import { defineMessages } from '../core';

/**
 * Forgot-password (email OTP) flow and the legacy /reset-password?token=... page.
 * Shared wording such as "Email address", "Show password" and password validation messages is
 * reused from the `auth` namespace.
 */
export default defineMessages(
  {
    // Shared chrome
    pageSubtitle: 'Account recovery for freelancers',
    stepProgress: 'Step {current} of {total}',
    backToSignIn: 'Back to sign in',

    // Step 1: email
    emailTitle: 'Forgot your password?',
    emailDescription:
      'Enter the email address you use for BriefReady. If it matches an account, we will send a 6-digit code to reset your password.',
    sendCode: 'Send code',
    sendingCode: 'Sending code...',

    // Step 2: code
    codeTitle: 'Check your email',
    codeSentTo: "If an account exists for {email}, we've sent a 6-digit code to it.",
    codeDeliveryHint:
      'It can take a minute to arrive. Check your spam or promotions folder if you do not see it.',
    codeLabel: 'Verification code',
    codeInputHint: 'Enter the 6 digits from the email. You can paste the whole code.',
    codeExpiresIn: 'The code expires in {minutes} minutes.',
    codeIncomplete: 'Enter all 6 digits of the code.',
    verifyCode: 'Verify code',
    verifyingCode: 'Verifying code...',
    resendCode: 'Resend code',
    resendingCode: 'Sending a new code...',
    resendIn: 'Resend in {time}',
    codeResent: 'If an account exists for {email}, a new code is on its way. Use the most recent code.',
    requestNewCode: 'This code can no longer be used. Request a new code to continue.',
    useDifferentEmail: 'Use a different email',
    devOtpTitle: 'Development only',
    devOtpBody: 'Email delivery is disabled in this local environment. Use this code to test the flow:',

    // Step 3: new password
    passwordTitle: 'Choose a new password',
    passwordDescription: 'Code verified. Choose a new password with at least 8 characters.',
    newPassword: 'New password',
    confirmNewPassword: 'Confirm new password',
    confirmNewPasswordPlaceholder: 'Re-enter your new password',
    updatePassword: 'Update password',
    updatingPassword: 'Updating password...',
    signOutEverywhereNote:
      'For your security, you will be signed out of all devices once the password is changed.',
    startOver: 'Start over',

    // Step 4: success
    successTitle: 'Password updated',
    successBody:
      'Your password has been changed and all existing sessions were signed out. Sign in with your new password.',
    redirecting: 'Taking you to the sign-in page...',
    goToLogin: 'Go to sign in',
    loginNotice: 'Your password has been updated. Sign in with your new password.',

    // Legacy emailed link (/reset-password?token=...)
    linkSubtitle: 'Set a new password for your account',
    linkTitle: 'Reset your password',
    linkDescription: 'Enter and confirm your new password below.',
    linkMissingTitle: 'This reset link is invalid or incomplete',
    linkMissingBody: 'Request a 6-digit code by email to reset your password instead.',
    requestCode: 'Request a reset code',
  },
  {
    hi: {
      pageSubtitle: 'फ्रीलांसरों के लिए खाता रिकवरी',
      stepProgress: '{total} में से चरण {current}',
      backToSignIn: 'साइन इन पर वापस जाएँ',

      emailTitle: 'पासवर्ड भूल गए?',
      emailDescription:
        'BriefReady के लिए इस्तेमाल किया जाने वाला ईमेल पता दर्ज करें। अगर यह किसी खाते से मेल खाता है, तो हम पासवर्ड रीसेट करने के लिए 6 अंकों का कोड भेजेंगे।',
      sendCode: 'कोड भेजें',
      sendingCode: 'कोड भेजा जा रहा है...',

      codeTitle: 'अपना ईमेल देखें',
      codeSentTo: 'अगर {email} से कोई खाता जुड़ा है, तो हमने उस पर 6 अंकों का कोड भेज दिया है।',
      codeDeliveryHint:
        'ईमेल आने में एक मिनट लग सकता है। न दिखे तो स्पैम या प्रमोशन फ़ोल्डर भी देखें।',
      codeLabel: 'सत्यापन कोड',
      codeInputHint: 'ईमेल में आए 6 अंक दर्ज करें। आप पूरा कोड एक साथ पेस्ट भी कर सकते हैं।',
      codeExpiresIn: 'यह कोड {minutes} मिनट में समाप्त हो जाएगा।',
      codeIncomplete: 'कृपया कोड के सभी 6 अंक दर्ज करें।',
      verifyCode: 'कोड सत्यापित करें',
      verifyingCode: 'कोड सत्यापित हो रहा है...',
      resendCode: 'कोड दोबारा भेजें',
      resendingCode: 'नया कोड भेजा जा रहा है...',
      resendIn: '{time} में दोबारा भेजें',
      codeResent: 'अगर {email} से कोई खाता जुड़ा है, तो नया कोड भेजा जा रहा है। सबसे नया कोड ही इस्तेमाल करें।',
      requestNewCode: 'यह कोड अब इस्तेमाल नहीं किया जा सकता। आगे बढ़ने के लिए नया कोड मँगाएँ।',
      useDifferentEmail: 'दूसरा ईमेल इस्तेमाल करें',
      devOtpTitle: 'केवल डेवलपमेंट के लिए',
      devOtpBody: 'इस लोकल एनवायरनमेंट में ईमेल भेजना बंद है। फ़्लो जाँचने के लिए यह कोड इस्तेमाल करें:',

      passwordTitle: 'नया पासवर्ड चुनें',
      passwordDescription: 'कोड सत्यापित हो गया। कम से कम 8 अक्षरों का नया पासवर्ड चुनें।',
      newPassword: 'नया पासवर्ड',
      confirmNewPassword: 'नए पासवर्ड की पुष्टि करें',
      confirmNewPasswordPlaceholder: 'नया पासवर्ड दोबारा दर्ज करें',
      updatePassword: 'पासवर्ड अपडेट करें',
      updatingPassword: 'पासवर्ड अपडेट हो रहा है...',
      signOutEverywhereNote:
        'आपकी सुरक्षा के लिए, पासवर्ड बदलते ही आप सभी डिवाइस से साइन आउट हो जाएँगे।',
      startOver: 'फिर से शुरू करें',

      successTitle: 'पासवर्ड अपडेट हो गया',
      successBody:
        'आपका पासवर्ड बदल दिया गया है और सभी मौजूदा सत्रों से साइन आउट कर दिया गया है। अपने नए पासवर्ड से साइन इन करें।',
      redirecting: 'आपको साइन इन पेज पर ले जाया जा रहा है...',
      goToLogin: 'साइन इन पर जाएँ',
      loginNotice: 'आपका पासवर्ड अपडेट हो गया है। अपने नए पासवर्ड से साइन इन करें।',

      linkSubtitle: 'अपने खाते के लिए नया पासवर्ड सेट करें',
      linkTitle: 'अपना पासवर्ड रीसेट करें',
      linkDescription: 'नीचे अपना नया पासवर्ड दर्ज करें और उसकी पुष्टि करें।',
      linkMissingTitle: 'यह रीसेट लिंक अमान्य या अधूरा है',
      linkMissingBody: 'इसके बजाय, पासवर्ड रीसेट करने के लिए ईमेल पर 6 अंकों का कोड मँगाएँ।',
      requestCode: 'रीसेट कोड मँगाएँ',
    },
    mr: {
      pageSubtitle: 'फ्रीलान्सरसाठी खाते पुनर्प्राप्ती',
      stepProgress: '{total} पैकी पायरी {current}',
      backToSignIn: 'साइन इन कडे परत जा',

      emailTitle: 'पासवर्ड विसरलात?',
      emailDescription:
        'BriefReady साठी तुम्ही वापरत असलेला ईमेल पत्ता टाका. तो एखाद्या खात्याशी जुळत असल्यास, पासवर्ड रीसेट करण्यासाठी आम्ही 6 अंकी कोड पाठवू.',
      sendCode: 'कोड पाठवा',
      sendingCode: 'कोड पाठवला जात आहे...',

      codeTitle: 'तुमचा ईमेल तपासा',
      codeSentTo: '{email} साठी खाते अस्तित्वात असल्यास, आम्ही त्यावर 6 अंकी कोड पाठवला आहे.',
      codeDeliveryHint:
        'ईमेल येण्यास एखादे मिनिट लागू शकते. दिसत नसल्यास स्पॅम किंवा प्रमोशन्स फोल्डरही तपासा.',
      codeLabel: 'पडताळणी कोड',
      codeInputHint: 'ईमेलमधील 6 अंक टाका. तुम्ही संपूर्ण कोड एकदम पेस्टही करू शकता.',
      codeExpiresIn: 'हा कोड {minutes} मिनिटांत कालबाह्य होईल.',
      codeIncomplete: 'कृपया कोडचे सर्व 6 अंक टाका.',
      verifyCode: 'कोड पडताळा',
      verifyingCode: 'कोड पडताळला जात आहे...',
      resendCode: 'कोड पुन्हा पाठवा',
      resendingCode: 'नवीन कोड पाठवला जात आहे...',
      resendIn: '{time} नंतर पुन्हा पाठवा',
      codeResent: '{email} साठी खाते अस्तित्वात असल्यास, नवीन कोड पाठवला जात आहे. सर्वात नवीन कोडच वापरा.',
      requestNewCode: 'हा कोड आता वापरता येणार नाही. पुढे जाण्यासाठी नवीन कोड मागवा.',
      useDifferentEmail: 'वेगळा ईमेल वापरा',
      devOtpTitle: 'फक्त डेव्हलपमेंटसाठी',
      devOtpBody: 'या लोकल एन्व्हायर्नमेंटमध्ये ईमेल पाठवणे बंद आहे. फ्लो तपासण्यासाठी हा कोड वापरा:',

      passwordTitle: 'नवीन पासवर्ड निवडा',
      passwordDescription: 'कोड पडताळला गेला. किमान 8 अक्षरांचा नवीन पासवर्ड निवडा.',
      newPassword: 'नवीन पासवर्ड',
      confirmNewPassword: 'नवीन पासवर्डची पुष्टी करा',
      confirmNewPasswordPlaceholder: 'नवीन पासवर्ड पुन्हा टाका',
      updatePassword: 'पासवर्ड अपडेट करा',
      updatingPassword: 'पासवर्ड अपडेट होत आहे...',
      signOutEverywhereNote:
        'तुमच्या सुरक्षिततेसाठी, पासवर्ड बदलताच तुम्ही सर्व डिव्हाइसवरून साइन आउट व्हाल.',
      startOver: 'पुन्हा सुरू करा',

      successTitle: 'पासवर्ड अपडेट झाला',
      successBody:
        'तुमचा पासवर्ड बदलला आहे आणि सर्व चालू सत्रांमधून साइन आउट केले आहे. नवीन पासवर्डने साइन इन करा.',
      redirecting: 'तुम्हाला साइन इन पेजवर नेले जात आहे...',
      goToLogin: 'साइन इन कडे जा',
      loginNotice: 'तुमचा पासवर्ड अपडेट झाला आहे. नवीन पासवर्डने साइन इन करा.',

      linkSubtitle: 'तुमच्या खात्यासाठी नवीन पासवर्ड सेट करा',
      linkTitle: 'तुमचा पासवर्ड रीसेट करा',
      linkDescription: 'खाली तुमचा नवीन पासवर्ड टाका आणि त्याची पुष्टी करा.',
      linkMissingTitle: 'ही रीसेट लिंक अवैध किंवा अपूर्ण आहे',
      linkMissingBody: 'त्याऐवजी, पासवर्ड रीसेट करण्यासाठी ईमेलवर 6 अंकी कोड मागवा.',
      requestCode: 'रीसेट कोड मागवा',
    },
  }
);
