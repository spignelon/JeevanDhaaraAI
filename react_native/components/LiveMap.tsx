import React, { useMemo } from 'react'
import { StyleSheet } from 'react-native'
import { WebView } from 'react-native-webview'
import { buildMapHtml, type LatLng } from './mapHtml'

interface Props {
  patient: LatLng
  ambulance: LatLng
  patientLabel?: string
  ambulanceLabel?: string
}

// Phones: Leaflet/OpenStreetMap inside a WebView (no map SDK keys needed on Android or iOS).
export default function LiveMap({ patient, ambulance, patientLabel = 'You', ambulanceLabel = 'Ambulance' }: Props) {
  const html = useMemo(
    () => buildMapHtml(patient, ambulance, { patient: patientLabel, ambulance: ambulanceLabel }),
    [patient.latitude, patient.longitude, ambulance.latitude, ambulance.longitude, patientLabel, ambulanceLabel]
  )
  return (
    <WebView
      style={styles.map}
      originWhitelist={['*']}
      source={{ html, baseUrl: 'https://localhost/' }}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      nestedScrollEnabled
    />
  )
}

const styles = StyleSheet.create({ map: { flex: 1 } })
