import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Switch,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getRequests, type DashboardRequest } from '../../lib/api';

const SPECIALITIES = [
  'General Physician',
  'Cardiologist',
  'Pediatrician',
  'Dermatologist',
  'Neurologist',
  'Orthopedic',
  'Gynecologist',
  'Psychiatrist',
];

const minutesAgo = (iso: string) => {
  const t = Date.parse(iso);
  if (!t) return '-';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
};

export default function DoctorDashboard() {
  const router = useRouter();
  const [isOnline, setIsOnline] = useState(true);
  const [selectedSpeciality, setSelectedSpeciality] = useState('General Physician');
  const [showSpecialityPicker, setShowSpecialityPicker] = useState(false);
  const [requests, setRequests] = useState<DashboardRequest[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setRequests(await getRequests());
      setLoadError(null);
    } catch {
      setLoadError('Could not reach the server. Pull down to retry.');
    }
  }, []);

  // Real consultation requests from the backend, refreshed every 10 seconds. Emergency SOS cases come first.
  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  const visible = requests.filter((r) => !hidden.includes(r.call_id));

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high':
        return '#ef4444';
      case 'medium':
        return '#f59e0b';
      case 'low':
        return '#10b981';
      default:
        return '#64748b';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header Banner */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.push('/')}>
          <Ionicons name="arrow-back" size={24} color="#0f172a" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Doctor Dashboard</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Status Banner */}
      <View style={styles.statusBanner}>
        <View style={styles.statusRow}>
          <View style={styles.statusLeft}>
            <TouchableOpacity
              style={styles.specialitySelector}
              onPress={() => setShowSpecialityPicker(!showSpecialityPicker)}
            >
              <Ionicons name="medical" size={20} color="#0284c7" />
              <Text style={styles.specialityText} numberOfLines={1}>
                {selectedSpeciality}
              </Text>
              <Ionicons
                name={showSpecialityPicker ? "chevron-up" : "chevron-down"}
                size={16}
                color="#64748b"
              />
            </TouchableOpacity>
          </View>
          <View style={styles.statusRight}>
            <Text style={styles.availabilityLabel}>
              {isOnline ? 'Online' : 'Offline'}
            </Text>
            <Switch
              value={isOnline}
              onValueChange={setIsOnline}
              trackColor={{ false: '#cbd5e1', true: '#86efac' }}
              thumbColor={isOnline ? '#16a34a' : '#f1f5f9'}
            />
          </View>
        </View>
      </View>

      {/* Speciality Picker Dropdown - Outside Banner */}
      {showSpecialityPicker && (
        <View style={styles.specialityDropdownContainer}>
          <ScrollView style={styles.specialityDropdown} nestedScrollEnabled>
            {SPECIALITIES.map((speciality, index) => (
              <TouchableOpacity
                key={speciality}
                style={[
                  styles.specialityOption,
                  selectedSpeciality === speciality && styles.specialityOptionSelected,
                  index === SPECIALITIES.length - 1 && styles.specialityOptionLast,
                ]}
                onPress={() => {
                  setSelectedSpeciality(speciality);
                  setShowSpecialityPicker(false);
                }}
              >
                <Text
                  style={[
                    styles.specialityOptionText,
                    selectedSpeciality === speciality && styles.specialityOptionTextSelected,
                  ]}
                >
                  {speciality}
                </Text>
                {selectedSpeciality === speciality && (
                  <Ionicons name="checkmark" size={20} color="#0284c7" />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Incoming Requests Section */}
      <ScrollView
        style={styles.requestsContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Incoming Consultation Requests</Text>
          <View style={styles.requestCount}>
            <Text style={styles.requestCountText}>{visible.length}</Text>
          </View>
        </View>

        {isOnline ? (
          <>
            {loadError && <Text style={[styles.concernText, { color: '#b91c1c', marginBottom: 8 }]}>{loadError}</Text>}
            {!loadError && visible.length === 0 && (
              <View style={styles.offlineContainer}>
                <Ionicons name="medkit-outline" size={64} color="#cbd5e1" />
                <Text style={styles.offlineTitle}>No requests yet</Text>
                <Text style={styles.offlineText}>Completed patient consultations appear here automatically.</Text>
              </View>
            )}
            {visible.map((request) => {
              const isSos = request.kind === 'emergency';
              const severity = isSos ? 'high' : 'low';
              return (
                <View key={request.call_id} style={[styles.requestCard, isSos && { borderColor: '#ef4444', borderWidth: 2 }]}>
                  <View style={styles.requestHeader}>
                    <View style={styles.patientInfo}>
                      <View style={[styles.avatarCircle, isSos && { backgroundColor: '#fee2e2' }]}>
                        <Text style={styles.avatarText}>{request.name.charAt(0).toUpperCase()}</Text>
                      </View>
                      <View>
                        <Text style={styles.patientName}>{request.name}</Text>
                        <Text style={styles.patientAge}>
                          {isSos ? 'Ambulance dispatched' : request.specialty} · {request.language.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.severityBadge, { backgroundColor: `${getSeverityColor(severity)}15` }]}>
                      <View style={[styles.severityDot, { backgroundColor: getSeverityColor(severity) }]} />
                      <Text style={[styles.severityText, { color: getSeverityColor(severity) }]}>
                        {isSos ? 'SOS' : 'routine'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.concernContainer}>
                    <Text style={styles.concernLabel}>Chief Complaint:</Text>
                    <Text style={styles.concernText}>{request.complaint}</Text>
                  </View>

                  {expanded === request.call_id && (
                    <View style={styles.concernContainer}>
                      {request.symptoms.length > 0 && (
                        <Text style={styles.concernText}>Symptoms: {request.symptoms.join(', ')}</Text>
                      )}
                      {!!request.summary && <Text style={[styles.concernText, { marginTop: 6 }]}>{request.summary}</Text>}
                      {!!request.location && <Text style={[styles.concernText, { marginTop: 6 }]}>Location: {request.location}</Text>}
                      <Text style={[styles.concernText, { marginTop: 6, color: '#64748b' }]}>ID: {request.call_id}</Text>
                    </View>
                  )}

                  <View style={styles.requestFooter}>
                    <View style={styles.waitTimeContainer}>
                      <Ionicons name="time-outline" size={16} color="#64748b" />
                      <Text style={styles.waitTimeText}>Waiting: {minutesAgo(request.created_at)}</Text>
                    </View>
                    <View style={styles.actionButtons}>
                      <TouchableOpacity style={styles.declineButton} onPress={() => setHidden((h) => [...h, request.call_id])}>
                        <Ionicons name="close" size={20} color="#ef4444" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => setExpanded(expanded === request.call_id ? null : request.call_id)}
                      >
                        <Ionicons name="document-text" size={20} color="#fff" />
                        <Text style={styles.acceptButtonText}>{expanded === request.call_id ? 'Hide' : 'Report'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        ) : (
          <View style={styles.offlineContainer}>
            <Ionicons name="moon" size={64} color="#cbd5e1" />
            <Text style={styles.offlineTitle}>You&apos;re Offline</Text>
            <Text style={styles.offlineText}>
              Turn on availability to receive consultation requests
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 40,
  },
  statusBanner: {
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLeft: {
    flex: 1,
  },
  specialitySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f9ff',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 8,
  },
  specialityText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0284c7',
    flex: 1,
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: 12,
  },
  availabilityLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0f172a',
  },
  specialityDropdownContainer: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  specialityDropdown: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    maxHeight: 280,
  },
  specialityOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  specialityOptionLast: {
    borderBottomWidth: 0,
  },
  specialityOptionSelected: {
    backgroundColor: '#f0f9ff',
  },
  specialityOptionText: {
    fontSize: 15,
    color: '#475569',
  },
  specialityOptionTextSelected: {
    color: '#0284c7',
    fontWeight: '600',
  },
  requestsContainer: {
    flex: 1,
    padding: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
  },
  requestCount: {
    backgroundColor: '#0284c7',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    minWidth: 28,
    alignItems: 'center',
  },
  requestCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
  },
  requestCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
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
  requestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  patientInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#e0f2fe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0284c7',
  },
  patientName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  patientAge: {
    fontSize: 13,
    color: '#64748b',
  },
  severityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 6,
  },
  severityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  severityText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  concernContainer: {
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  concernLabel: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 4,
    fontWeight: '500',
  },
  concernText: {
    fontSize: 14,
    color: '#0f172a',
    lineHeight: 20,
  },
  requestFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  waitTimeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  waitTimeText: {
    fontSize: 13,
    color: '#64748b',
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  declineButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16a34a',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    gap: 6,
  },
  acceptButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  offlineContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  offlineTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#475569',
    marginTop: 16,
    marginBottom: 8,
  },
  offlineText: {
    fontSize: 14,
    color: '#94a3b8',
    textAlign: 'center',
    maxWidth: 250,
  },
});
