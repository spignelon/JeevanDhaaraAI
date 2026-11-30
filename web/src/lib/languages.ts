// Languages offered to the patient. `code` is an ISO 639-1 code (what Wispr Flow and the backend expect),
// `tts` is the locale used by the phone's text-to-speech.

export type LangCode = 'hi' | 'ta' | 'bn' | 'kn' | 'te' | 'mr' | 'en'

export interface UiStrings {
  greeting: string
  tapToTalk: string
  tapToStop: string
  listening: string
  thinking: string
  notHeard: string
  typeInstead: string
  typeHere: string
  send: string
  speakInstead: string
  summaryTitle: string
  replay: string
  speaking: string
  justTalk: string
  hearing: string
}

export interface Language {
  code: LangCode
  label: string // native script
  english: string
  tts: string
  ui: UiStrings
}

export const LANGUAGES: Language[] = [
  {
    code: 'hi', label: 'हिन्दी', english: 'Hindi', tts: 'hi-IN',
    ui: {
      greeting: 'नमस्ते! मैं जीवनधारा हूँ। आपका नाम क्या है, और आपको क्या तकलीफ़ है?',
      tapToTalk: 'बोलने के लिए दबाएँ', tapToStop: 'बोलना हो गया? फिर से दबाएँ', listening: 'सुन रही हूँ…',
      thinking: 'समझ रही हूँ…', notHeard: 'मुझे साफ़ सुनाई नहीं दिया। कृपया शांत जगह जाकर फिर से बोलिए।',
      typeInstead: 'लिखकर बताएँ', typeHere: 'यहाँ लिखिए', send: 'भेजें', speakInstead: 'बोलकर बताएँ',
      summaryTitle: 'आपके लिए सलाह', replay: 'फिर से सुनें',
      speaking: 'बोल रही हूँ…', justTalk: 'बस बोलिए, मैं सुन रही हूँ', hearing: 'आप बोल रहे हैं…',
    },
  },
  {
    code: 'ta', label: 'தமிழ்', english: 'Tamil', tts: 'ta-IN',
    ui: {
      greeting: 'வணக்கம்! நான் ஜீவன்தாரா. உங்கள் பெயர் என்ன, என்ன பிரச்சனை?',
      tapToTalk: 'பேச அழுத்துங்கள்', tapToStop: 'பேசி முடித்தீர்களா? மீண்டும் அழுத்துங்கள்', listening: 'கேட்கிறேன்…',
      thinking: 'புரிந்துகொள்கிறேன்…', notHeard: 'தெளிவாகக் கேட்கவில்லை. அமைதியான இடத்தில் மீண்டும் சொல்லுங்கள்.',
      typeInstead: 'எழுதிச் சொல்லுங்கள்', typeHere: 'இங்கே எழுதுங்கள்', send: 'அனுப்பு', speakInstead: 'பேசிச் சொல்லுங்கள்',
      summaryTitle: 'உங்களுக்கான அறிவுரை', replay: 'மீண்டும் கேளுங்கள்',
      speaking: 'பேசுகிறேன்…', justTalk: 'பேசுங்கள், நான் கேட்கிறேன்', hearing: 'நீங்கள் பேசுகிறீர்கள்…',
    },
  },
  {
    code: 'bn', label: 'বাংলা', english: 'Bengali', tts: 'bn-IN',
    ui: {
      greeting: 'নমস্কার! আমি জীবনধারা। আপনার নাম কী, আর কী সমস্যা হচ্ছে?',
      tapToTalk: 'বলতে চাপুন', tapToStop: 'বলা শেষ? আবার চাপুন', listening: 'শুনছি…',
      thinking: 'বোঝার চেষ্টা করছি…', notHeard: 'পরিষ্কার শুনতে পাইনি। শান্ত জায়গায় গিয়ে আবার বলুন।',
      typeInstead: 'লিখে জানান', typeHere: 'এখানে লিখুন', send: 'পাঠান', speakInstead: 'বলে জানান',
      summaryTitle: 'আপনার জন্য পরামর্শ', replay: 'আবার শুনুন',
      speaking: 'বলছি…', justTalk: 'শুধু বলুন, আমি শুনছি', hearing: 'আপনি বলছেন…',
    },
  },
  {
    code: 'kn', label: 'ಕನ್ನಡ', english: 'Kannada', tts: 'kn-IN',
    ui: {
      greeting: 'ನಮಸ್ಕಾರ! ನಾನು ಜೀವನಧಾರಾ. ನಿಮ್ಮ ಹೆಸರೇನು, ಏನು ತೊಂದರೆ?',
      tapToTalk: 'ಮಾತನಾಡಲು ಒತ್ತಿ', tapToStop: 'ಮಾತು ಮುಗಿದಿದೆಯೇ? ಮತ್ತೆ ಒತ್ತಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…',
      thinking: 'ಅರ್ಥಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…', notHeard: 'ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಶಾಂತ ಸ್ಥಳದಲ್ಲಿ ಮತ್ತೆ ಹೇಳಿ.',
      typeInstead: 'ಬರೆದು ಹೇಳಿ', typeHere: 'ಇಲ್ಲಿ ಬರೆಯಿರಿ', send: 'ಕಳುಹಿಸಿ', speakInstead: 'ಮಾತನಾಡಿ ಹೇಳಿ',
      summaryTitle: 'ನಿಮಗಾಗಿ ಸಲಹೆ', replay: 'ಮತ್ತೆ ಕೇಳಿ',
      speaking: 'ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ…', justTalk: 'ಮಾತನಾಡಿ, ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ', hearing: 'ನೀವು ಮಾತನಾಡುತ್ತಿದ್ದೀರಿ…',
    },
  },
  {
    code: 'te', label: 'తెలుగు', english: 'Telugu', tts: 'te-IN',
    ui: {
      greeting: 'నమస్కారం! నేను జీవన్‌ధార. మీ పేరేమిటి, ఏమి సమస్య?',
      tapToTalk: 'మాట్లాడటానికి నొక్కండి', tapToStop: 'మాట్లాడటం అయిపోయిందా? మళ్లీ నొక్కండి', listening: 'వింటున్నాను…',
      thinking: 'అర్థం చేసుకుంటున్నాను…', notHeard: 'స్పష్టంగా వినిపించలేదు. నిశ్శబ్దమైన చోట మళ్లీ చెప్పండి.',
      typeInstead: 'రాసి చెప్పండి', typeHere: 'ఇక్కడ రాయండి', send: 'పంపండి', speakInstead: 'మాట్లాడి చెప్పండి',
      summaryTitle: 'మీ కోసం సలహా', replay: 'మళ్లీ వినండి',
      speaking: 'మాట్లాడుతున్నాను…', justTalk: 'మాట్లాడండి, నేను వింటున్నాను', hearing: 'మీరు మాట్లాడుతున్నారు…',
    },
  },
  {
    code: 'mr', label: 'मराठी', english: 'Marathi', tts: 'mr-IN',
    ui: {
      greeting: 'नमस्कार! मी जीवनधारा. तुमचे नाव काय, आणि काय त्रास होतोय?',
      tapToTalk: 'बोलण्यासाठी दाबा', tapToStop: 'बोलून झाले? पुन्हा दाबा', listening: 'ऐकत आहे…',
      thinking: 'समजून घेत आहे…', notHeard: 'नीट ऐकू आले नाही. शांत जागी जाऊन पुन्हा बोला.',
      typeInstead: 'लिहून सांगा', typeHere: 'इथे लिहा', send: 'पाठवा', speakInstead: 'बोलून सांगा',
      summaryTitle: 'तुमच्यासाठी सल्ला', replay: 'पुन्हा ऐका',
      speaking: 'बोलत आहे…', justTalk: 'फक्त बोला, मी ऐकत आहे', hearing: 'तुम्ही बोलत आहात…',
    },
  },
  {
    code: 'en', label: 'English', english: 'English', tts: 'en-IN',
    ui: {
      greeting: "Hello! I'm JeevanDhaara. What is your name, and what is troubling you?",
      tapToTalk: 'Tap to speak', tapToStop: 'Done speaking? Tap again', listening: 'Listening…',
      thinking: 'Understanding…', notHeard: 'I could not hear that clearly. Please move somewhere quiet and say it again.',
      typeInstead: 'Type instead', typeHere: 'Type here', send: 'Send', speakInstead: 'Speak instead',
      summaryTitle: 'Advice for you', replay: 'Listen again',
      speaking: 'Speaking…', justTalk: 'Just talk. I am listening.', hearing: 'I can hear you…',
    },
  },
]

export const getLanguage = (code?: string): Language =>
  LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[LANGUAGES.length - 1]
