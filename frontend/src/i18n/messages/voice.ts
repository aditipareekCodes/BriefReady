import { defineMessages } from '../core';

/** Voice input: live dictation, audio recording/upload for server transcription and read-aloud. */
export default defineMessages(
  {
    controlsLabel: 'Voice and text answer',

    // Live dictation (browser Web Speech API)
    dictate: 'Dictate',
    dictateAgain: 'Dictate more',
    dictateAria: 'Live dictation in {language}',
    stopDictation: 'Stop dictation',
    listening: 'Listening…',
    listeningStatus: 'Listening in {language}. Speak now — your words appear in the answer box.',
    dictationStopped: 'Dictation stopped. Review and edit the text before continuing.',
    interimLabel: 'Hearing',
    dictationPrivacy:
      'Live dictation uses your browser’s speech recognition, which may send audio to the browser vendor’s servers (for example Google for Chrome).',
    dictationLanguageNote: 'Dictation in Hindi and Marathi depends on your browser’s support.',
    dictationUnsupported:
      'Live dictation isn’t available in this browser. Use Chrome or Edge, or type your answer.',
    errorPermission:
      'Microphone access is blocked. Click the lock or site-settings icon in the address bar, allow the microphone, then try again — or type your answer.',
    errorServiceNotAllowed:
      'The browser blocked its speech recognition service. Allow the microphone in site settings, try Chrome or Edge, or type your answer.',
    errorNoSpeech: 'No speech was detected. Check your microphone, speak a little closer and try again.',
    errorNetwork:
      'The browser’s speech service could not be reached. Check your internet connection and try again, or type your answer.',
    errorAudioCapture: 'No microphone was found. Connect a microphone and try again, or type your answer.',
    errorLanguageNotSupported:
      'This browser can’t dictate in {language}. Switch the language, try Chrome or Edge, or type your answer.',
    errorDictationGeneric: 'Live dictation stopped unexpectedly. Try again or type your answer.',
    errorMicInUse: 'The microphone is being used by another app. Close that app and try again.',

    // Recording for server transcription (MediaRecorder)
    recordAudio: 'Record audio',
    recordAudioAria: 'Record audio for server transcription, up to {max}',
    reRecord: 'Record again',
    stopRecording: 'Stop recording',
    recordingStatus: 'Recording {elapsed} / {max}',
    recordingLimitReached: 'The {max} limit was reached, so the recording stopped.',
    recordingStarted: 'Recording started. Press Stop recording when you are done.',
    recordingInterrupted: 'Recording stopped because another voice input started. Nothing was sent.',
    recordingDiscarded: 'Recording stopped because the page was hidden. Nothing was sent.',
    recordingUnsupported:
      'Audio recording isn’t supported in this browser. Use live dictation, upload a file or type your answer.',
    recordingEmpty: 'The recording is empty. Please speak clearly and try again.',
    serverUnavailable: 'Server transcription isn’t configured — use live dictation or type your answer.',
    serverChecking: 'Checking whether server transcription is available…',

    // Audio file upload
    uploadAudio: 'Upload audio',
    uploadAudioAria: 'Choose an audio file',
    uploadHint: 'MP3, WAV, M4A, WebM, OGG, AAC, FLAC or MP4 audio · up to {size} MB · up to {duration}',
    fileTypeInvalid:
      '“{name}” isn’t a supported audio file. Choose MP3, WAV, M4A, WebM, OGG, AAC, FLAC or MP4 audio.',
    fileTooLarge: 'This file is {size}. The limit is {max} MB — choose a shorter or compressed recording.',
    fileEmpty: 'This file is empty. Choose another recording.',
    fileTooLong: 'This recording is {duration} long. The limit is {max}.',
    fileReadFailed: 'The file could not be read. Please choose it again.',
    readingDuration: 'Reading length…',
    durationUnknown: 'Length unknown',
    sizeKb: '{size} KB',
    sizeMb: '{size} MB',
    selectedFileLabel: 'Selected audio file',
    removeFile: 'Remove',
    removeFileAria: 'Remove {name}',
    replaceFile: 'Replace',
    replaceFileAria: 'Replace {name} with another file',
    audioPreviewLabel: 'Preview of {name}',
    transcribe: 'Transcribe',
    transcribeAria: 'Transcribe {name}',
    transcribeAgain: 'Transcribe again',
    uploading: 'Uploading… {percent}%',
    uploadProgressLabel: 'Upload progress',
    processingAudio: 'Upload complete — transcribing…',
    cancelUpload: 'Cancel',
    cancelUploadAria: 'Cancel the upload',
    uploadCancelled: 'Upload cancelled. Your file is still selected, so you can try again.',
    transcribedBadge: 'Transcribed',
    transcriptionAdded: 'Transcription added below. Review and edit it before continuing.',
    transcribing: 'Transcribing speech…',
    transcriptionFailed: 'Speech transcription failed. You can try again or type your answer.',

    // Read aloud (speech synthesis)
    readAloud: 'Read aloud',
    readAloudAria: 'Read the question aloud',
    stopReading: 'Stop reading',
    noVoiceForLanguage:
      'No {language} voice is installed on this device, so it may be read with a different voice or not at all.',
    speechFailed: 'This device could not read the text aloud.',

    // Transcript editing
    transcriptLabel: 'Your answer — spoken or typed (editable)',
    translationLabel: 'English translation for review (editable)',
    placeholder: 'Speak or type your answer…',
    analyse: 'Analyse text',
    analyseAria: 'Analyse the edited text',
    analysing: 'Analysing text…',
    analyseFailed: 'Unable to analyse the text. Please try again.',
    editedBadge: 'Edited',
    unclearTitle: 'Unclear audio — the transcription needs review',
    unclearWarning:
      'Some spoken words sounded unclear. Please review and edit the text, or record again, before submitting.',
    retry: 'Retry',
    extractedSummaryLabel: 'Extracted requirement note',
    serverPrivacy:
      'Recorded or uploaded audio is transcribed in memory and discarded immediately. Raw audio is never saved.',
    detectedLanguageAria: 'Detected language: {language}',

    // Language names (used inside other sentences and for the detected-language tag)
    langEn: 'English',
    langHi: 'Hindi',
    langMr: 'Marathi',
    langHiEn: 'Hinglish (Hindi + English)',
    langMrEn: 'Marathi + English',
    langUnknown: 'Unidentified',
  },
  {
    hi: {
      controlsLabel: 'आवाज़ और टेक्स्ट से उत्तर',

      dictate: 'बोलकर लिखें',
      dictateAgain: 'और बोलें',
      dictateAria: '{language} में लाइव डिक्टेशन',
      stopDictation: 'डिक्टेशन रोकें',
      listening: 'सुन रहे हैं…',
      listeningStatus: '{language} में सुन रहे हैं। अब बोलिए — आपके शब्द उत्तर बॉक्स में दिखेंगे।',
      dictationStopped: 'डिक्टेशन रुक गया। आगे बढ़ने से पहले टेक्स्ट जाँचें और सुधारें।',
      interimLabel: 'सुना जा रहा है',
      dictationPrivacy:
        'लाइव डिक्टेशन आपके ब्राउज़र की स्पीच रिकग्निशन का उपयोग करता है, जो ऑडियो को ब्राउज़र कंपनी के सर्वर (जैसे Chrome के लिए Google) पर भेज सकता है।',
      dictationLanguageNote: 'हिन्दी और मराठी में डिक्टेशन आपके ब्राउज़र के समर्थन पर निर्भर करता है।',
      dictationUnsupported:
        'इस ब्राउज़र में लाइव डिक्टेशन उपलब्ध नहीं है। Chrome या Edge इस्तेमाल करें, या अपना उत्तर टाइप करें।',
      errorPermission:
        'माइक्रोफ़ोन की अनुमति बंद है। एड्रेस बार में ताले या साइट सेटिंग्स आइकन पर क्लिक करें, माइक्रोफ़ोन की अनुमति दें और फिर से कोशिश करें — या अपना उत्तर टाइप करें।',
      errorServiceNotAllowed:
        'ब्राउज़र ने अपनी स्पीच रिकग्निशन सेवा रोक दी है। साइट सेटिंग्स में माइक्रोफ़ोन की अनुमति दें, Chrome या Edge आज़माएँ, या अपना उत्तर टाइप करें।',
      errorNoSpeech: 'कोई आवाज़ सुनाई नहीं दी। अपना माइक्रोफ़ोन जाँचें, थोड़ा पास से बोलें और फिर से कोशिश करें।',
      errorNetwork:
        'ब्राउज़र की स्पीच सेवा से संपर्क नहीं हो सका। अपना इंटरनेट कनेक्शन जाँचकर फिर से कोशिश करें, या अपना उत्तर टाइप करें।',
      errorAudioCapture: 'कोई माइक्रोफ़ोन नहीं मिला। माइक्रोफ़ोन जोड़कर फिर से कोशिश करें, या अपना उत्तर टाइप करें।',
      errorLanguageNotSupported:
        'यह ब्राउज़र {language} में डिक्टेशन नहीं कर सकता। भाषा बदलें, Chrome या Edge आज़माएँ, या अपना उत्तर टाइप करें।',
      errorDictationGeneric: 'लाइव डिक्टेशन अचानक रुक गया। फिर से कोशिश करें या अपना उत्तर टाइप करें।',
      errorMicInUse: 'माइक्रोफ़ोन किसी दूसरे ऐप में इस्तेमाल हो रहा है। वह ऐप बंद करके फिर से कोशिश करें।',

      recordAudio: 'ऑडियो रिकॉर्ड करें',
      recordAudioAria: 'सर्वर ट्रांसक्रिप्शन के लिए ऑडियो रिकॉर्ड करें, अधिकतम {max}',
      reRecord: 'फिर से रिकॉर्ड करें',
      stopRecording: 'रिकॉर्डिंग रोकें',
      recordingStatus: 'रिकॉर्डिंग {elapsed} / {max}',
      recordingLimitReached: '{max} की सीमा पूरी हो गई, इसलिए रिकॉर्डिंग रुक गई।',
      recordingStarted: 'रिकॉर्डिंग शुरू हो गई। पूरा होने पर “रिकॉर्डिंग रोकें” दबाएँ।',
      recordingInterrupted: 'दूसरा वॉइस इनपुट शुरू होने के कारण रिकॉर्डिंग रुक गई। कुछ भी नहीं भेजा गया।',
      recordingDiscarded: 'पेज छिप जाने के कारण रिकॉर्डिंग रुक गई। कुछ भी नहीं भेजा गया।',
      recordingUnsupported:
        'इस ब्राउज़र में ऑडियो रिकॉर्डिंग समर्थित नहीं है। लाइव डिक्टेशन इस्तेमाल करें, फ़ाइल अपलोड करें या अपना उत्तर टाइप करें।',
      recordingEmpty: 'रिकॉर्डिंग खाली है। कृपया साफ़ बोलें और फिर से कोशिश करें।',
      serverUnavailable: 'सर्वर ट्रांसक्रिप्शन कॉन्फ़िगर नहीं है — लाइव डिक्टेशन इस्तेमाल करें या अपना उत्तर टाइप करें।',
      serverChecking: 'जाँच रहे हैं कि सर्वर ट्रांसक्रिप्शन उपलब्ध है या नहीं…',

      uploadAudio: 'ऑडियो अपलोड करें',
      uploadAudioAria: 'ऑडियो फ़ाइल चुनें',
      uploadHint: 'MP3, WAV, M4A, WebM, OGG, AAC, FLAC या MP4 ऑडियो · अधिकतम {size} MB · अधिकतम {duration}',
      fileTypeInvalid:
        '“{name}” समर्थित ऑडियो फ़ाइल नहीं है। MP3, WAV, M4A, WebM, OGG, AAC, FLAC या MP4 ऑडियो चुनें।',
      fileTooLarge: 'यह फ़ाइल {size} की है। सीमा {max} MB है — छोटी या कंप्रेस की हुई रिकॉर्डिंग चुनें।',
      fileEmpty: 'यह फ़ाइल खाली है। कोई दूसरी रिकॉर्डिंग चुनें।',
      fileTooLong: 'यह रिकॉर्डिंग {duration} लंबी है। सीमा {max} है।',
      fileReadFailed: 'फ़ाइल पढ़ी नहीं जा सकी। कृपया उसे फिर से चुनें।',
      readingDuration: 'अवधि पढ़ी जा रही है…',
      durationUnknown: 'अवधि अज्ञात',
      sizeKb: '{size} KB',
      sizeMb: '{size} MB',
      selectedFileLabel: 'चुनी गई ऑडियो फ़ाइल',
      removeFile: 'हटाएँ',
      removeFileAria: '{name} हटाएँ',
      replaceFile: 'बदलें',
      replaceFileAria: '{name} की जगह दूसरी फ़ाइल चुनें',
      audioPreviewLabel: '{name} की झलक',
      transcribe: 'ट्रांसक्राइब करें',
      transcribeAria: '{name} को ट्रांसक्राइब करें',
      transcribeAgain: 'फिर से ट्रांसक्राइब करें',
      uploading: 'अपलोड हो रहा है… {percent}%',
      uploadProgressLabel: 'अपलोड की प्रगति',
      processingAudio: 'अपलोड पूरा — ट्रांसक्राइब हो रहा है…',
      cancelUpload: 'रद्द करें',
      cancelUploadAria: 'अपलोड रद्द करें',
      uploadCancelled: 'अपलोड रद्द किया गया। आपकी फ़ाइल अभी भी चुनी हुई है, आप फिर से कोशिश कर सकते हैं।',
      transcribedBadge: 'ट्रांसक्राइब हो गया',
      transcriptionAdded: 'ट्रांसक्रिप्शन नीचे जोड़ दिया गया है। आगे बढ़ने से पहले इसे जाँचें और सुधारें।',
      transcribing: 'आवाज़ को टेक्स्ट में बदला जा रहा है…',
      transcriptionFailed: 'आवाज़ को टेक्स्ट में बदलना विफल रहा। फिर से कोशिश करें या अपना उत्तर टाइप करें।',

      readAloud: 'पढ़कर सुनाएँ',
      readAloudAria: 'प्रश्न पढ़कर सुनाएँ',
      stopReading: 'पढ़ना रोकें',
      noVoiceForLanguage:
        'इस डिवाइस पर कोई {language} आवाज़ इंस्टॉल नहीं है, इसलिए इसे किसी दूसरी आवाज़ में पढ़ा जा सकता है या बिल्कुल नहीं पढ़ा जाएगा।',
      speechFailed: 'यह डिवाइस टेक्स्ट पढ़कर नहीं सुना सका।',

      transcriptLabel: 'आपका उत्तर — बोला या लिखा हुआ (संपादन योग्य)',
      translationLabel: 'समीक्षा के लिए अंग्रेज़ी अनुवाद (संपादन योग्य)',
      placeholder: 'अपना उत्तर बोलें या टाइप करें…',
      analyse: 'टेक्स्ट का विश्लेषण करें',
      analyseAria: 'सुधारे गए टेक्स्ट का विश्लेषण करें',
      analysing: 'टेक्स्ट का विश्लेषण हो रहा है…',
      analyseFailed: 'टेक्स्ट का विश्लेषण नहीं हो सका। कृपया फिर से कोशिश करें।',
      editedBadge: 'संपादित',
      unclearTitle: 'अस्पष्ट ऑडियो — ट्रांसक्रिप्शन की समीक्षा ज़रूरी है',
      unclearWarning:
        'बोले गए कुछ शब्द स्पष्ट नहीं थे। सबमिट करने से पहले कृपया टेक्स्ट जाँचें और सुधारें, या फिर से रिकॉर्ड करें।',
      retry: 'फिर से कोशिश करें',
      extractedSummaryLabel: 'निकाली गई आवश्यकता',
      serverPrivacy:
        'रिकॉर्ड या अपलोड किया गया ऑडियो मेमोरी में ही ट्रांसक्राइब होकर तुरंत हटा दिया जाता है। मूल ऑडियो कभी सेव नहीं होता।',
      detectedLanguageAria: 'पहचानी गई भाषा: {language}',

      langEn: 'अंग्रेज़ी',
      langHi: 'हिन्दी',
      langMr: 'मराठी',
      langHiEn: 'हिंग्लिश (हिन्दी + अंग्रेज़ी)',
      langMrEn: 'मराठी + अंग्रेज़ी',
      langUnknown: 'अज्ञात',
    },
    mr: {
      controlsLabel: 'आवाज आणि मजकुराद्वारे उत्तर',

      dictate: 'बोलून लिहा',
      dictateAgain: 'आणखी बोला',
      dictateAria: '{language} मध्ये लाइव्ह डिक्टेशन',
      stopDictation: 'डिक्टेशन थांबवा',
      listening: 'ऐकत आहोत…',
      listeningStatus: '{language} मध्ये ऐकत आहोत. आता बोला — तुमचे शब्द उत्तराच्या चौकटीत दिसतील.',
      dictationStopped: 'डिक्टेशन थांबले. पुढे जाण्यापूर्वी मजकूर तपासा आणि दुरुस्त करा.',
      interimLabel: 'ऐकले जात आहे',
      dictationPrivacy:
        'लाइव्ह डिक्टेशन तुमच्या ब्राउझरचे स्पीच रिकग्निशन वापरते, जे ऑडिओ ब्राउझर कंपनीच्या सर्व्हरवर (उदा. Chrome साठी Google) पाठवू शकते.',
      dictationLanguageNote: 'हिंदी आणि मराठीतील डिक्टेशन तुमच्या ब्राउझरच्या समर्थनावर अवलंबून आहे.',
      dictationUnsupported:
        'या ब्राउझरमध्ये लाइव्ह डिक्टेशन उपलब्ध नाही. Chrome किंवा Edge वापरा, किंवा तुमचे उत्तर टाइप करा.',
      errorPermission:
        'मायक्रोफोनची परवानगी बंद आहे. ॲड्रेस बारमधील कुलूप किंवा साइट सेटिंग्ज आयकॉनवर क्लिक करा, मायक्रोफोनला परवानगी द्या आणि पुन्हा प्रयत्न करा — किंवा तुमचे उत्तर टाइप करा.',
      errorServiceNotAllowed:
        'ब्राउझरने त्याची स्पीच रिकग्निशन सेवा अवरोधित केली आहे. साइट सेटिंग्जमध्ये मायक्रोफोनला परवानगी द्या, Chrome किंवा Edge वापरून पहा, किंवा तुमचे उत्तर टाइप करा.',
      errorNoSpeech: 'कोणताही आवाज ऐकू आला नाही. तुमचा मायक्रोफोन तपासा, थोडे जवळून बोला आणि पुन्हा प्रयत्न करा.',
      errorNetwork:
        'ब्राउझरच्या स्पीच सेवेशी संपर्क होऊ शकला नाही. तुमचे इंटरनेट कनेक्शन तपासून पुन्हा प्रयत्न करा, किंवा तुमचे उत्तर टाइप करा.',
      errorAudioCapture: 'मायक्रोफोन सापडला नाही. मायक्रोफोन जोडून पुन्हा प्रयत्न करा, किंवा तुमचे उत्तर टाइप करा.',
      errorLanguageNotSupported:
        'हा ब्राउझर {language} मध्ये डिक्टेशन करू शकत नाही. भाषा बदला, Chrome किंवा Edge वापरून पहा, किंवा तुमचे उत्तर टाइप करा.',
      errorDictationGeneric: 'लाइव्ह डिक्टेशन अचानक थांबले. पुन्हा प्रयत्न करा किंवा तुमचे उत्तर टाइप करा.',
      errorMicInUse: 'मायक्रोफोन दुसऱ्या ॲपमध्ये वापरला जात आहे. ते ॲप बंद करून पुन्हा प्रयत्न करा.',

      recordAudio: 'ऑडिओ रेकॉर्ड करा',
      recordAudioAria: 'सर्व्हर ट्रान्सक्रिप्शनसाठी ऑडिओ रेकॉर्ड करा, जास्तीत जास्त {max}',
      reRecord: 'पुन्हा रेकॉर्ड करा',
      stopRecording: 'रेकॉर्डिंग थांबवा',
      recordingStatus: 'रेकॉर्डिंग {elapsed} / {max}',
      recordingLimitReached: '{max} ची मर्यादा पूर्ण झाली, त्यामुळे रेकॉर्डिंग थांबले.',
      recordingStarted: 'रेकॉर्डिंग सुरू झाले. पूर्ण झाल्यावर “रेकॉर्डिंग थांबवा” दाबा.',
      recordingInterrupted: 'दुसरे व्हॉइस इनपुट सुरू झाल्यामुळे रेकॉर्डिंग थांबले. काहीही पाठवले गेले नाही.',
      recordingDiscarded: 'पेज लपल्यामुळे रेकॉर्डिंग थांबले. काहीही पाठवले गेले नाही.',
      recordingUnsupported:
        'या ब्राउझरमध्ये ऑडिओ रेकॉर्डिंग समर्थित नाही. लाइव्ह डिक्टेशन वापरा, फाइल अपलोड करा किंवा तुमचे उत्तर टाइप करा.',
      recordingEmpty: 'रेकॉर्डिंग रिकामी आहे. कृपया स्पष्ट बोला आणि पुन्हा प्रयत्न करा.',
      serverUnavailable: 'सर्व्हर ट्रान्सक्रिप्शन कॉन्फिगर केलेले नाही — लाइव्ह डिक्टेशन वापरा किंवा तुमचे उत्तर टाइप करा.',
      serverChecking: 'सर्व्हर ट्रान्सक्रिप्शन उपलब्ध आहे का ते तपासत आहोत…',

      uploadAudio: 'ऑडिओ अपलोड करा',
      uploadAudioAria: 'ऑडिओ फाइल निवडा',
      uploadHint: 'MP3, WAV, M4A, WebM, OGG, AAC, FLAC किंवा MP4 ऑडिओ · जास्तीत जास्त {size} MB · जास्तीत जास्त {duration}',
      fileTypeInvalid:
        '“{name}” ही समर्थित ऑडिओ फाइल नाही. MP3, WAV, M4A, WebM, OGG, AAC, FLAC किंवा MP4 ऑडिओ निवडा.',
      fileTooLarge: 'ही फाइल {size} आहे. मर्यादा {max} MB आहे — लहान किंवा कॉम्प्रेस केलेली रेकॉर्डिंग निवडा.',
      fileEmpty: 'ही फाइल रिकामी आहे. दुसरी रेकॉर्डिंग निवडा.',
      fileTooLong: 'ही रेकॉर्डिंग {duration} लांब आहे. मर्यादा {max} आहे.',
      fileReadFailed: 'फाइल वाचता आली नाही. कृपया ती पुन्हा निवडा.',
      readingDuration: 'कालावधी वाचत आहोत…',
      durationUnknown: 'कालावधी अज्ञात',
      sizeKb: '{size} KB',
      sizeMb: '{size} MB',
      selectedFileLabel: 'निवडलेली ऑडिओ फाइल',
      removeFile: 'काढा',
      removeFileAria: '{name} काढा',
      replaceFile: 'बदला',
      replaceFileAria: '{name} ऐवजी दुसरी फाइल निवडा',
      audioPreviewLabel: '{name} चे पूर्वावलोकन',
      transcribe: 'ट्रान्सक्राइब करा',
      transcribeAria: '{name} ट्रान्सक्राइब करा',
      transcribeAgain: 'पुन्हा ट्रान्सक्राइब करा',
      uploading: 'अपलोड होत आहे… {percent}%',
      uploadProgressLabel: 'अपलोडची प्रगती',
      processingAudio: 'अपलोड पूर्ण — ट्रान्सक्राइब होत आहे…',
      cancelUpload: 'रद्द करा',
      cancelUploadAria: 'अपलोड रद्द करा',
      uploadCancelled: 'अपलोड रद्द केले. तुमची फाइल अजूनही निवडलेली आहे, तुम्ही पुन्हा प्रयत्न करू शकता.',
      transcribedBadge: 'ट्रान्सक्राइब झाले',
      transcriptionAdded: 'ट्रान्सक्रिप्शन खाली जोडले आहे. पुढे जाण्यापूर्वी ते तपासा आणि दुरुस्त करा.',
      transcribing: 'आवाजाचे मजकुरात रूपांतर होत आहे…',
      transcriptionFailed: 'आवाजाचे मजकुरात रूपांतर अयशस्वी झाले. पुन्हा प्रयत्न करा किंवा तुमचे उत्तर टाइप करा.',

      readAloud: 'वाचून दाखवा',
      readAloudAria: 'प्रश्न वाचून दाखवा',
      stopReading: 'वाचन थांबवा',
      noVoiceForLanguage:
        'या डिव्हाइसवर {language} आवाज इंस्टॉल केलेला नाही, त्यामुळे तो दुसऱ्या आवाजात वाचला जाऊ शकतो किंवा अजिबात वाचला जाणार नाही.',
      speechFailed: 'हे डिव्हाइस मजकूर वाचून दाखवू शकले नाही.',

      transcriptLabel: 'तुमचे उत्तर — बोललेले किंवा टाइप केलेले (संपादित करण्यायोग्य)',
      translationLabel: 'पडताळणीसाठी इंग्रजी भाषांतर (संपादित करण्यायोग्य)',
      placeholder: 'तुमचे उत्तर बोला किंवा टाइप करा…',
      analyse: 'मजकुराचे विश्लेषण करा',
      analyseAria: 'दुरुस्त केलेल्या मजकुराचे विश्लेषण करा',
      analysing: 'मजकुराचे विश्लेषण होत आहे…',
      analyseFailed: 'मजकुराचे विश्लेषण करता आले नाही. कृपया पुन्हा प्रयत्न करा.',
      editedBadge: 'संपादित',
      unclearTitle: 'अस्पष्ट ऑडिओ — ट्रान्सक्रिप्शन तपासणे आवश्यक आहे',
      unclearWarning:
        'बोललेले काही शब्द अस्पष्ट होते. सबमिट करण्यापूर्वी कृपया मजकूर तपासा आणि दुरुस्त करा, किंवा पुन्हा रेकॉर्ड करा.',
      retry: 'पुन्हा प्रयत्न करा',
      extractedSummaryLabel: 'स्पष्ट केलेली आवश्यकता',
      serverPrivacy:
        'रेकॉर्ड किंवा अपलोड केलेला ऑडिओ मेमरीमध्येच ट्रान्सक्राइब होऊन लगेच हटवला जातो. मूळ ऑडिओ कधीही जतन केला जात नाही.',
      detectedLanguageAria: 'ओळखलेली भाषा: {language}',

      langEn: 'इंग्रजी',
      langHi: 'हिंदी',
      langMr: 'मराठी',
      langHiEn: 'हिंग्लिश (हिंदी + इंग्रजी)',
      langMrEn: 'मराठी + इंग्रजी',
      langUnknown: 'अज्ञात',
    },
  }
);
