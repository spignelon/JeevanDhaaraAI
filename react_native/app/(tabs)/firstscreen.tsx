import { Link, useRouter } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import LottieView from '../../components/Lottie'
import * as Speech from 'expo-speech'
import * as Location from 'expo-location'
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio'
import {
  analyzeQuery,
  converse,
  getConfig,
  KeyNotSetError,
  transcribeAudio,
  type ServerConfig,
  type Turn,
} from '../../lib/api'
import { LANGUAGES, type Language } from '../../lib/languages'

type Phase = 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking' | 'analyzing'
type Message = { speaker: 'doctor' | 'patient'; text: string }

const SILENCE_DB = -38 // below this level counts as silence
const SILENCE_STOP_MS = 1800 // stop recording after this much silence once the patient has spoken
const MAX_RECORD_MS = 60000
const MAX_FAILURES_BEFORE_TEXT = 2

const FirstScreen = () => {
  const router = useRouter()
  const [lang, setLang] = useState<Language | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [config, setConfig] = useState<ServerConfig | null>(null)
  const [textMode, setTextMode] = useState(false)
  const [draft, setDraft] = useState('')
  const [failures, setFailures] = useState(0)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [needsRetry, setNeedsRetry] = useState(false)

  const scrollRef = useRef<ScrollView>(null)
  const pulse = useRef(new Animated.Value(1)).current
  const historyRef = useRef<Turn[]>([])
  const nameRef = useRef('')
  const summaryRef = useRef('')
  const redFlagRef = useRef(false)
  const startRef = useRef<number>(0)
  const finishedRef = useRef(false)
  const stoppingRef = useRef(false)
  const speechSeen = useRef(false)
  const silentSince = useRef<number | null>(null)
  const coordsRef = useRef<{ latitude: number; longitude: number } | null>(null)
  const failuresRef = useRef(0)

  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true })
  const recState = useAudioRecorderState(recorder, 250)

  // What the backend can do right now (keys set or not)
  useEffect(() => {
    getConfig()
      .then((c) => {
        setConfig(c)
        if (!c.speech_to_text) setTextMode(true)
      })
      .catch(() => setConfig(null))
  }, [])

  // Pulse while recording
  useEffect(() => {
    if (phase !== 'recording') {
      pulse.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [phase, pulse])

  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100)
  }, [messages])

  useEffect(() => () => void Speech.stop(), [])

  const addMessage = (speaker: Message['speaker'], text: string) =>
    setMessages((prev) => [...prev, { speaker, text }])

  // ------------------------------------------------------------ speaking

  const speak = useCallback(
    (text: string, language: Language, onFinished?: () => void) => {
      let called = false
      const done = () => {
        if (called) return
        called = true
        setPhase((p) => (p === 'speaking' ? 'idle' : p))
        onFinished?.()
      }
      setPhase('speaking')
      try {
        Speech.speak(text, {
          language: language.tts,
          rate: 0.95,
          onDone: done,
          onStopped: done,
          onError: done,
        })
      } catch {
        done()
        return
      }
      // Some phones have no voice for the language and never call back: do not leave the patient waiting.
      setTimeout(done, Math.min(20000, 2500 + text.length * 110))
    },
    []
  )

  // ------------------------------------------------------------ start of consultation

  const startConsultation = async (picked: Language) => {
    setLang(picked)
    setMessages([{ speaker: 'doctor', text: picked.ui.greeting }])
    historyRef.current = [{ role: 'assistant', text: picked.ui.greeting }]
    startRef.current = Date.now()
    finishedRef.current = false
    redFlagRef.current = false
    nameRef.current = ''
    summaryRef.current = ''
    speak(picked.ui.greeting, picked)

    // Location is optional: it only improves the ambulance map.
    try {
      const perm = await Location.requestForegroundPermissionsAsync()
      if (perm.granted) {
        const pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
        ])
        if (pos) coordsRef.current = { latitude: pos.coords.latitude, longitude: pos.coords.longitude }
      }
    } catch {}
  }

  // ------------------------------------------------------------ recording

  const startRecording = async () => {
    Speech.stop()
    setErrorText(null)
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync()
      if (!perm.granted) {
        setTextMode(true)
        setErrorText('Microphone permission is off. You can type your answers instead.')
        return
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true })
      await recorder.prepareToRecordAsync()
      speechSeen.current = false
      silentSince.current = null
      recorder.record()
      setPhase('recording')
    } catch {
      setPhase('idle')
      setTextMode(true)
      setErrorText('Could not start the microphone. You can type your answers instead.')
    }
  }

  const stopRecording = useCallback(async () => {
    if (stoppingRef.current || !lang) return
    stoppingRef.current = true
    try {
      await recorder.stop()
      const uri = recorder.uri
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})
      if (!uri) {
        handleNotHeard()
        return
      }
      setPhase('transcribing')
      const result = await transcribeAudio(uri, lang.code)
      if (!result.text.trim()) {
        handleNotHeard()
        return
      }
      failuresRef.current = 0
      setFailures(0)
      await processTurn(result.text.trim())
    } catch (e) {
      if (e instanceof KeyNotSetError) {
        setTextMode(true)
        setConfig((c) => (c ? { ...c, speech_to_text: false } : c))
        setPhase('idle')
      } else {
        handleNotHeard()
      }
    } finally {
      stoppingRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, recorder])

  // Auto-stop once the patient has spoken and then gone quiet (needs metering; otherwise tap again to stop)
  useEffect(() => {
    if (!recState.isRecording) return
    if (recState.durationMillis > MAX_RECORD_MS) {
      stopRecording()
      return
    }
    const level = recState.metering
    if (level == null) return
    const now = Date.now()
    if (level > SILENCE_DB) {
      speechSeen.current = true
      silentSince.current = null
    } else if (speechSeen.current) {
      if (silentSince.current == null) silentSince.current = now
      else if (now - silentSince.current > SILENCE_STOP_MS) stopRecording()
    }
  }, [recState, stopRecording])

  const handleNotHeard = () => {
    if (!lang) return
    failuresRef.current += 1
    setFailures(failuresRef.current)
    if (failuresRef.current >= MAX_FAILURES_BEFORE_TEXT) setTextMode(true)
    addMessage('doctor', lang.ui.notHeard)
    speak(lang.ui.notHeard, lang)
  }

  // ------------------------------------------------------------ one conversation turn

  const processTurn = async (text: string) => {
    if (!lang) return
    addMessage('patient', text)
    historyRef.current = [...historyRef.current, { role: 'patient', text }]
    setPhase('thinking')
    try {
      const res = await converse(lang.code, historyRef.current, nameRef.current)
      if (res.patient_name) nameRef.current = res.patient_name
      summaryRef.current = res.english_summary
      redFlagRef.current = redFlagRef.current || res.red_flag
      historyRef.current = [...historyRef.current, { role: 'assistant', text: res.reply }]
      addMessage('doctor', res.reply)
      if (res.done) {
        speak(res.reply, lang, finishConsultation)
      } else {
        speak(res.reply, lang)
      }
    } catch {
      setPhase('idle')
      setErrorText('Could not reach the server. Check your connection and try again.')
    }
  }

  const sendDraft = async () => {
    const text = draft.trim()
    if (!text || phase === 'thinking' || phase === 'analyzing') return
    setDraft('')
    Speech.stop()
    await processTurn(text)
  }

  // ------------------------------------------------------------ hand over to the triage agents

  const finishConsultation = async () => {
    if (finishedRef.current || !lang) return
    finishedRef.current = true
    setNeedsRetry(false)
    setErrorText(null)
    setPhase('analyzing')

    const seconds = Math.max(0, Math.floor((Date.now() - startRef.current) / 1000))
    const durationStr = `${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`
    const callId = `CALL_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
    const name = (nameRef.current || 'Patient').replace(/[.\n]/g, ' ').trim()
    const gps = coordsRef.current
      ? `Patient GPS: ${coordsRef.current.latitude.toFixed(5)},${coordsRef.current.longitude.toFixed(5)}. `
      : ''
    const transcript = historyRef.current
      .map((t) => `${t.role === 'assistant' ? 'Doctor' : 'Patient'}: ${t.text}`)
      .join('\n')
    const summary = (summaryRef.current || '').replace(/\s+/g, ' ')

    // Same shape the triage service has always parsed. call_id joins the app, services and database.
    const query = `Call ID: ${callId}. Patient name: ${name}. Language: ${lang.code}. ${gps}Red flag: ${
      redFlagRef.current ? 'yes' : 'no'
    }. Patient had a voice consultation lasting ${durationStr}.

English summary: ${summary}

Full conversation transcript:
${transcript}`

    try {
      const result = await analyzeQuery(query)
      const params = { callId, lang: lang.code }
      if (result.classification === 'emergency') router.replace({ pathname: '/emergency', params })
      else router.replace({ pathname: '/report', params })
    } catch {
      finishedRef.current = false
      setPhase('idle')
      setNeedsRetry(true)
      setErrorText('Could not analyse the consultation. If this is urgent, call 112.')
    }
  }

  // ------------------------------------------------------------ UI

  const busy = phase === 'transcribing' || phase === 'thinking' || phase === 'analyzing'
  const onMicPress = () => {
    if (busy) return
    if (phase === 'recording') stopRecording()
    else startRecording()
  }

  const statusText = () => {
    if (!lang) return ''
    if (phase === 'recording') return lang.ui.tapToStop
    if (phase === 'transcribing' || phase === 'thinking') return lang.ui.thinking
    if (phase === 'analyzing') return 'Analyzing…'
    return lang.ui.tapToTalk
  }

  const call112 = () => Linking.openURL('tel:112')

  // Language picker
  if (!lang) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.pickerContent}>
          <Image source={require('../../assets/images/logo.png')} style={styles.pickerLogo} resizeMode="contain" />
          <Text style={styles.pickerTitle}>अपनी भाषा चुनें · Choose your language</Text>
          <View style={styles.langGrid}>
            {LANGUAGES.map((l) => (
              <TouchableOpacity
                key={l.code}
                style={styles.langButton}
                onPress={() => startConsultation(l)}
                accessibilityRole="button"
                accessibilityLabel={l.english}
              >
                <Text style={styles.langLabel}>{l.label}</Text>
                <Text style={styles.langEnglish}>{l.english}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Link href="/" asChild>
            <TouchableOpacity style={styles.backButton}>
              <Text style={styles.backButtonText}>← Back to Home</Text>
            </TouchableOpacity>
          </Link>
          <TouchableOpacity style={styles.call112Small} onPress={call112}>
            <Text style={styles.call112Text}>📞 Call 112</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {phase === 'analyzing' && (
        <View style={styles.processingOverlay}>
          <View style={styles.processingCard}>
            <ActivityIndicator size="large" color="#14b8a6" />
            <Text style={styles.processingText}>Analyzing consultation...</Text>
            <Text style={styles.processingSubtext}>Please wait</Text>
          </View>
        </View>
      )}

      <View style={styles.topRow}>
        <TouchableOpacity
          onPress={() => {
            Speech.stop()
            setLang(null)
          }}
          style={styles.topChip}
        >
          <Text style={styles.topChipText}>🌐 {lang.label}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={call112} style={[styles.topChip, styles.topChipDanger]}>
          <Text style={[styles.topChipText, { color: '#fff' }]}>📞 Call 112</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.doctorAnimationContainer}>
        <View style={styles.doctorIconWrapper}>
          <LottieView
            source={require('../../assets/animations/ai-bot.json')}
          emoji="🩺"
          size={56}
            autoPlay
            loop
            style={styles.lottieAnimation}
          />
          {phase === 'recording' && <View style={styles.activePulse} />}
        </View>
        <Text style={styles.doctorTitle}>JeevanDhaara AI</Text>
      </View>

      {config && !config.speech_to_text && (
        <Text style={styles.banner}>
          Speech key not set (WISPR_API_KEY / GEMINI_API_KEY). Type your answers instead.
        </Text>
      )}
      {config && config.speech_to_text && !config.gemini && (
        <Text style={styles.banner}>AI key not set (GEMINI_API_KEY). Using simple scripted questions.</Text>
      )}
      {errorText && <Text style={[styles.banner, styles.bannerError]}>{errorText}</Text>}

      <View style={styles.transcriptContainer}>
        <ScrollView ref={scrollRef} style={styles.transcriptScrollView} showsVerticalScrollIndicator={false}>
          {messages.map((m, i) => (
            <View key={i} style={styles.messageContainer}>
              <Text style={m.speaker === 'doctor' ? styles.aiMessage : styles.patientMessage}>
                {m.speaker === 'doctor' ? '🩺 ' : '👤 '}
                {m.text}
              </Text>
            </View>
          ))}
        </ScrollView>
      </View>

      {needsRetry ? (
        <TouchableOpacity style={styles.voiceButtonWide} onPress={finishConsultation}>
          <Text style={styles.voiceButtonText}>Try again</Text>
        </TouchableOpacity>
      ) : textMode ? (
        <View style={styles.textRow}>
          <TextInput
            style={styles.textInput}
            value={draft}
            onChangeText={setDraft}
            placeholder={lang.ui.typeHere}
            placeholderTextColor="#94a3b8"
            multiline
            onSubmitEditing={sendDraft}
            editable={!busy}
          />
          <TouchableOpacity style={styles.sendButton} onPress={sendDraft} disabled={busy}>
            <Text style={styles.voiceButtonText}>{lang.ui.send}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.micArea}>
          <Animated.View style={{ transform: [{ scale: pulse }] }}>
            <TouchableOpacity
              style={[styles.micButton, phase === 'recording' && styles.micButtonActive, busy && styles.micButtonBusy]}
              onPress={onMicPress}
              accessibilityRole="button"
              accessibilityLabel={statusText()}
            >
              {busy ? <ActivityIndicator color="#fff" size="large" /> : <Text style={styles.micIcon}>{phase === 'recording' ? '⏹' : '🎤'}</Text>}
            </TouchableOpacity>
          </Animated.View>
          <Text style={styles.micStatus}>{statusText()}</Text>
        </View>
      )}

      {config?.speech_to_text !== false && !needsRetry && (
        <TouchableOpacity onPress={() => setTextMode((v) => !v)} style={styles.switchMode}>
          <Text style={styles.switchModeText}>{textMode ? lang.ui.speakInstead : lang.ui.typeInstead}</Text>
        </TouchableOpacity>
      )}

      {failures >= MAX_FAILURES_BEFORE_TEXT && (
        <TouchableOpacity style={styles.call112Big} onPress={call112}>
          <Text style={styles.call112BigText}>📞 Call 112</Text>
        </TouchableOpacity>
      )}
    </KeyboardAvoidingView>
  )
}

export default FirstScreen

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f9ff', padding: 20, paddingTop: 44 },
  pickerContent: { alignItems: 'center', paddingBottom: 40 },
  pickerLogo: { width: 260, height: 80, marginBottom: 12 },
  pickerTitle: { fontSize: 20, fontWeight: '700', color: '#0c4a6e', textAlign: 'center', marginBottom: 20 },
  langGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginBottom: 20 },
  langButton: {
    width: 150,
    paddingVertical: 18,
    borderRadius: 16,
    backgroundColor: 'white',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#14b8a6',
    shadowColor: '#14b8a6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  langLabel: { fontSize: 26, fontWeight: '700', color: '#0c4a6e' },
  langEnglish: { fontSize: 13, color: '#64748b', marginTop: 4 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  topChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  topChipDanger: { backgroundColor: '#dc2626', borderColor: '#dc2626' },
  topChipText: { fontSize: 15, fontWeight: '700', color: '#0c4a6e' },
  doctorAnimationContainer: { alignItems: 'center', marginBottom: 8, paddingVertical: 6 },
  doctorIconWrapper: {
    position: 'relative',
    width: 110,
    height: 110,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 55,
    shadowColor: '#14b8a6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 12,
  },
  lottieAnimation: { width: 110, height: 110 },
  activePulse: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: '#14b8a6',
    opacity: 0.2,
  },
  doctorTitle: { fontSize: 24, fontWeight: 'bold', color: '#0c4a6e', marginTop: 10 },
  banner: {
    backgroundColor: '#fef3c7',
    color: '#92400e',
    padding: 10,
    borderRadius: 10,
    fontSize: 13,
    marginBottom: 8,
    textAlign: 'center',
  },
  bannerError: { backgroundColor: '#fee2e2', color: '#991b1b' },
  transcriptContainer: {
    flex: 1,
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  transcriptScrollView: { flex: 1 },
  messageContainer: { marginBottom: 10, paddingHorizontal: 4 },
  aiMessage: { fontSize: 18, color: '#0f766e', fontWeight: '600', lineHeight: 26 },
  patientMessage: { fontSize: 18, color: '#334155', fontWeight: '500', lineHeight: 26 },
  micArea: { alignItems: 'center', marginBottom: 8 },
  micButton: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#14b8a6',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#14b8a6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  micButtonActive: { backgroundColor: '#ef4444', shadowColor: '#ef4444' },
  micButtonBusy: { backgroundColor: '#94a3b8', shadowColor: '#94a3b8' },
  micIcon: { fontSize: 52 },
  micStatus: { marginTop: 10, fontSize: 17, fontWeight: '600', color: '#0c4a6e', textAlign: 'center' },
  textRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginBottom: 8 },
  textInput: {
    flex: 1,
    minHeight: 52,
    maxHeight: 110,
    backgroundColor: 'white',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 18,
    color: '#0f172a',
  },
  sendButton: { backgroundColor: '#14b8a6', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12 },
  voiceButtonWide: { backgroundColor: '#14b8a6', paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  voiceButtonText: { color: 'white', fontSize: 18, fontWeight: '700' },
  switchMode: { alignItems: 'center', paddingVertical: 8 },
  switchModeText: { color: '#0284c7', fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  call112Big: { backgroundColor: '#dc2626', paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  call112BigText: { color: 'white', fontSize: 22, fontWeight: '800' },
  call112Small: { marginTop: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 20, backgroundColor: '#dc2626' },
  call112Text: { color: 'white', fontSize: 16, fontWeight: '700' },
  backButton: {
    backgroundColor: 'transparent',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  backButtonText: { color: '#64748b', fontSize: 16, fontWeight: '600' },
  processingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    zIndex: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 16,
    minWidth: 200,
    elevation: 8,
  },
  processingText: { fontSize: 18, fontWeight: '600', color: '#0c4a6e', textAlign: 'center' },
  processingSubtext: { fontSize: 14, color: '#64748b', textAlign: 'center' },
})
