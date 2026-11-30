"""Language data used when Gemini is not available, plus red-flag detection."""
import re
from typing import Dict, List

LANGUAGE_NAMES: Dict[str, str] = {
    "hi": "Hindi (हिन्दी)",
    "ta": "Tamil (தமிழ்)",
    "bn": "Bengali (বাংলা)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "te": "Telugu (తెలుగు)",
    "mr": "Marathi (मराठी)",
    "en": "English",
}

# Five short follow-up questions: duration, severity, location, fever/breathing, existing conditions.
SCRIPTED_QUESTIONS: Dict[str, List[str]] = {
    "en": [
        "How many days have you had this problem?",
        "On a scale of 1 to 10, how bad is the pain or discomfort?",
        "Where exactly in your body do you feel it?",
        "Do you have fever or trouble breathing?",
        "Do you have any other illness, or take any medicine?",
    ],
    "hi": [
        "यह तकलीफ़ कितने दिनों से है?",
        "1 से 10 के बीच, दर्द या परेशानी कितनी तेज़ है?",
        "यह शरीर में ठीक कहाँ महसूस होता है?",
        "क्या आपको बुखार है या सांस लेने में तकलीफ़ है?",
        "क्या आपको कोई और बीमारी है, या आप कोई दवा लेते हैं?",
    ],
    "ta": [
        "இந்தப் பிரச்சனை எத்தனை நாட்களாக இருக்கிறது?",
        "1 முதல் 10 வரை, வலி எவ்வளவு கடுமையாக உள்ளது?",
        "உடலில் சரியாக எங்கே வலிக்கிறது?",
        "காய்ச்சல் அல்லது மூச்சு விடுவதில் சிரமம் உள்ளதா?",
        "வேறு ஏதேனும் நோய் உள்ளதா, அல்லது மருந்து சாப்பிடுகிறீர்களா?",
    ],
    "bn": [
        "এই সমস্যাটা কত দিন ধরে হচ্ছে?",
        "১ থেকে ১০-এর মধ্যে, ব্যথা বা কষ্ট কতটা তীব্র?",
        "শরীরের ঠিক কোথায় অনুভব করছেন?",
        "আপনার কি জ্বর আছে বা শ্বাস নিতে কষ্ট হচ্ছে?",
        "আপনার অন্য কোনো অসুখ আছে, বা কোনো ওষুধ খান?",
    ],
    "kn": [
        "ಈ ತೊಂದರೆ ಎಷ್ಟು ದಿನಗಳಿಂದ ಇದೆ?",
        "1 ರಿಂದ 10 ರ ಮಟ್ಟದಲ್ಲಿ, ನೋವು ಎಷ್ಟು ತೀವ್ರವಾಗಿದೆ?",
        "ದೇಹದಲ್ಲಿ ಸರಿಯಾಗಿ ಎಲ್ಲಿ ನೋವಾಗುತ್ತಿದೆ?",
        "ನಿಮಗೆ ಜ್ವರ ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇದೆಯೇ?",
        "ಬೇರೆ ಯಾವುದಾದರೂ ಕಾಯಿಲೆ ಇದೆಯೇ, ಅಥವಾ ಔಷಧಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತೀರಾ?",
    ],
    "te": [
        "ఈ సమస్య ఎన్ని రోజులుగా ఉంది?",
        "1 నుండి 10 వరకు, నొప్పి ఎంత తీవ్రంగా ఉంది?",
        "శరీరంలో సరిగ్గా ఎక్కడ నొప్పిగా ఉంది?",
        "మీకు జ్వరం లేదా శ్వాస తీసుకోవడంలో ఇబ్బంది ఉందా?",
        "మీకు ఇంకేదైనా జబ్బు ఉందా, లేదా మందులు వాడుతున్నారా?",
    ],
    "mr": [
        "हा त्रास किती दिवसांपासून आहे?",
        "१ ते १० पैकी, वेदना किती तीव्र आहे?",
        "शरीरात नेमके कुठे जाणवते?",
        "तुम्हाला ताप आहे का किंवा श्वास घ्यायला त्रास होतो का?",
        "तुम्हाला इतर कोणता आजार आहे का, किंवा औषध घेता का?",
    ],
}

CLOSING: Dict[str, str] = {
    "en": "Thank you. I am checking everything you told me now.",
    "hi": "धन्यवाद। मैं आपकी बताई सारी बातें अभी जाँच रही हूँ।",
    "ta": "நன்றி. நீங்கள் சொன்ன அனைத்தையும் இப்போது பரிசோதிக்கிறேன்.",
    "bn": "ধন্যবাদ। আপনি যা বললেন সব এখন দেখছি।",
    "kn": "ಧನ್ಯವಾದಗಳು. ನೀವು ಹೇಳಿದ ಎಲ್ಲವನ್ನೂ ಈಗ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇನೆ.",
    "te": "ధన్యవాదాలు. మీరు చెప్పినవన్నీ ఇప్పుడు పరిశీలిస్తున్నాను.",
    "mr": "धन्यवाद. तुम्ही सांगितलेले सर्व आता तपासत आहे.",
}

URGENT: Dict[str, str] = {
    "en": "This may be serious. I am alerting help right now.",
    "hi": "यह गंभीर हो सकता है। मैं अभी मदद बुला रही हूँ।",
    "ta": "இது தீவிரமாக இருக்கலாம். உடனே உதவிக்கு அழைக்கிறேன்.",
    "bn": "এটা গুরুতর হতে পারে। আমি এখনই সাহায্য ডাকছি।",
    "kn": "ಇದು ಗಂಭೀರವಾಗಿರಬಹುದು. ನಾನು ಈಗಲೇ ಸಹಾಯಕ್ಕೆ ಕರೆಯುತ್ತಿದ್ದೇನೆ.",
    "te": "ఇది తీవ్రమైనది కావచ్చు. నేను ఇప్పుడే సహాయం పిలుస్తున్నాను.",
    "mr": "हे गंभीर असू शकते. मी आत्ता मदत बोलावत आहे.",
}

# Red-flag phrases (English + common Hindi/Hinglish and a few native-script words).
# These force the emergency path even when speech recognition confidence is low.
_RED_FLAG_PATTERNS = [
    r"(?=[\s\S]*(?:chest|seene|seena|\bsina\b|\bsine\b|chh?ati|चेस्ट|सीन[ेा]|छाती))(?=[\s\S]*(?:pain|ache|dard|दर्द|दरद))(?=[\s\S]*(?:sweat|\barms?\b|\bjaw|breath|pas+ina|pas+een|paseen|haath|\bhath\b|jabda|jabra|saans|पसीन|हाथ|जबड़|सांस|साँस))",
    r"can'?t breathe", r"cannot breathe", r"unable to breathe", r"not breathing", r"difficulty breathing",
    r"unconscious", r"not responding", r"passed out", r"fainted",
    r"heavy bleeding", r"bleeding (a lot|won'?t stop|heavily)", r"spurting",
    r"chest pain.*(sweat|\barm|\bjaw|breath)", r"(sweat|\barm|\bjaw|breath).*chest pain", r"crushing chest",
    r"face (is )?droop", r"slurred speech", r"seizure", r"poison", r"overdose", r"heart attack", r"stroke",
    r"saans nahi", r"saans nahin", r"sans nahi", r"behosh", r"bahut khoon", r"seene mein bahut dard",
    r"सांस नहीं", r"साँस नहीं", r"बेहोश", r"बहुत खून", r"सीने में तेज़? दर्द", r"दिल का दौरा", r"ज़हर",
    r"மூச்சு விட முடியவில்லை", r"மயக்கம்", r"শ্বাস নিতে পারছি না", r"অজ্ঞান",
    r"ಉಸಿರಾಡಲು ಆಗುತ್ತಿಲ್ಲ", r"ಪ್ರಜ್ಞೆ ತಪ್ಪ", r"శ్వాస తీసుకోలేకపోతున్నా", r"స్పృహ తప్పి", r"श्वास घेता येत नाही", r"बेशुद्ध",
]
_RED_FLAG_RE = re.compile("|".join(_RED_FLAG_PATTERNS), re.IGNORECASE)


def has_red_flag(text: str) -> bool:
    return bool(text and _RED_FLAG_RE.search(text))
