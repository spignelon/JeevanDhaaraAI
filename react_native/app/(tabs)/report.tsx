import { Link, useLocalSearchParams } from 'expo-router'
import * as Speech from 'expo-speech'
import React, { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, Image, ActivityIndicator } from 'react-native'
import LottieView from '../../components/Lottie'
import { localize, pollStatus, type StatusResponse } from '../../lib/api'
import { getLanguage } from '../../lib/languages'

const ReportScreen = () => {
  const params = useLocalSearchParams<{ callId?: string; lang?: string }>()
  const language = getLanguage(params.lang)
  const [advice, setAdvice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [reportData, setReportData] = useState<StatusResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReportData = async () => {
      if (!params.callId) {
        setIsLoading(false)
        return
      }

      try {
        setIsLoading(true)
        const data = await pollStatus(params.callId, {
          maxAttempts: 20,
          interval: 3000,
          onProgress: (attempt, max) => {
            console.log(`Polling report data: ${attempt}/${max}`)
          },
        })
        setReportData(data)
        setError(null)
      } catch (err) {
        console.error('Error fetching report data:', err)
        setError('Failed to load report details')
      } finally {
        setIsLoading(false)
      }
    }

    fetchReportData()
  }, [params.callId])

  // Extract medical record details with fallbacks
  const medicalRecord =
    reportData?.medical_record_details && typeof reportData.medical_record_details === 'object'
      ? reportData.medical_record_details
      : null

  const patientName = medicalRecord?.patient_information?.name || 'Patient'
  const consultationDate = medicalRecord?.patient_information?.date || '-'
  const duration = medicalRecord?.patient_information?.duration || '-'
  const chiefComplaint = medicalRecord?.chief_complaint || 'No consultation record found.'
  const symptoms = medicalRecord?.reported_symptoms || []
  const aiAnalysis = medicalRecord?.ai_analysis || ''
  const recommendedSpecialty = medicalRecord?.recommended_specialty || 'General Physician'

  // Plain-language advice in the patient's own language, spoken aloud and shown in large type
  useEffect(() => {
    if (!medicalRecord) return
    let cancelled = false
    const english = `${aiAnalysis} Please see a ${recommendedSpecialty} doctor.`
    localize(language.code, english).then((text) => {
      if (cancelled) return
      setAdvice(text)
      Speech.speak(text, { language: language.tts, rate: 0.95 })
    })
    return () => {
      cancelled = true
      Speech.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medicalRecord?.call_id])

  if (isLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color="#14b8a6" />
        <Text style={styles.loadingText}>Loading consultation report...</Text>
      </View>
    )
  }
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={true}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Consultation Report</Text>
        <Text style={styles.headerSubtitle}>AI Triage Summary (not a diagnosis)</Text>
        <LottieView
          source={require('../../assets/animations/DNA-Doctor.json')}
          emoji="🧬"
          size={60}
          autoPlay
          loop
          style={styles.dnaAnimation}
        />
      </View>

      {/* Advice in the patient's language */}
      {advice && (
        <View style={[styles.card, styles.highlightCard]}>
          <Text style={styles.cardTitle}>{language.ui.summaryTitle}</Text>
          <Text style={[styles.description, { fontSize: 22, lineHeight: 32 }]}>{advice}</Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              Speech.stop()
              Speech.speak(advice, { language: language.tts, rate: 0.95 })
            }}
          >
            <Text style={styles.primaryButtonText}>🔊 {language.ui.replay}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Patient Info Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Patient Information</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Name:</Text>
          <Text style={styles.infoValue}>{patientName}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Date:</Text>
          <Text style={styles.infoValue}>{consultationDate}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Duration:</Text>
          <Text style={styles.infoValue}>{duration}</Text>
        </View>
      </View>

      {/* Chief Complaint Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Chief Complaint</Text>
        <Text style={styles.description}>
          {chiefComplaint}
        </Text>
      </View>

      {/* Symptoms Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Reported Symptoms</Text>
        {symptoms.map((symptom, index) => (
          <View key={index} style={styles.symptomItem}>
            <Text style={styles.bulletPoint}>•</Text>
            <Text style={styles.symptomText}>{symptom}</Text>
          </View>
        ))}
      </View>

      {/* AI Analysis Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI Analysis</Text>
        <Text style={styles.description}>
          {aiAnalysis}
        </Text>
      </View>

      {/* Recommended Specialist Card */}
      <View style={[styles.card, styles.highlightCard]}>
        <Text style={styles.cardTitle}>Recommended Specialist</Text>
        <Text style={styles.specialistName}>{recommendedSpecialty}</Text>
        <Text style={styles.urgencyLevel}>Urgency Level: Routine (Non-Emergency)</Text>
      </View>

      {/* Back to Home */}
      <Link href="/" asChild>
        <TouchableOpacity style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back to Home</Text>
        </TouchableOpacity>
      </Link>

      {/* Bottom Logo */}
      <View style={styles.bottomLogoContainer}>
        <Image
          source={require('../../assets/images/logo.png')}
          style={styles.bottomLogo}
          resizeMode="contain"
        />
      </View>
    </ScrollView>
  )
}

export default ReportScreen

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f0f9ff',
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 12,
  },
  contentContainer: {
    padding: 20,
    paddingTop: 50,
    paddingBottom: 30,
  },
  header: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 30,
  },
  dnaAnimation: {
    width: '100%',
    height: 200,
    marginTop: 30,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#0c4a6e',
    marginBottom: 8,
  },
  headerSubtitle: {
    fontSize: 16,
    color: '#64748b',
    fontStyle: 'italic',
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  highlightCard: {
    backgroundColor: '#ecfdf5',
    borderWidth: 2,
    borderColor: '#14b8a6',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0c4a6e',
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  infoLabel: {
    fontSize: 15,
    color: '#64748b',
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 15,
    color: '#0c4a6e',
    fontWeight: '600',
  },
  description: {
    fontSize: 15,
    color: '#334155',
    lineHeight: 22,
  },
  symptomItem: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  bulletPoint: {
    fontSize: 16,
    color: '#14b8a6',
    marginRight: 8,
    fontWeight: 'bold',
  },
  symptomText: {
    fontSize: 15,
    color: '#334155',
    flex: 1,
  },
  specialistName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#14b8a6',
    marginBottom: 8,
  },
  urgencyLevel: {
    fontSize: 15,
    color: '#0c4a6e',
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: '#14b8a6',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: '#14b8a6',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#0c4a6e',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: '#0c4a6e',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  secondaryButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '700',
  },
  backButton: {
    backgroundColor: 'transparent',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: 20,
  },
  backButtonText: {
    color: '#64748b',
    fontSize: 16,
    fontWeight: '600',
  },
  bottomLogoContainer: {
    alignItems: 'center',
    marginTop: 20,
    paddingBottom: 30,
  },
  bottomLogo: {
    width: 160,
    height: 160,
    opacity: 0.7,
  },
})
