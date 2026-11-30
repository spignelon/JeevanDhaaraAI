import React, { useMemo } from 'react'
import { buildMapHtml, type LatLng } from './mapHtml'

interface Props {
  patient: LatLng
  ambulance: LatLng
  patientLabel?: string
  ambulanceLabel?: string
}

// Web: the same Leaflet page inside an iframe.
export default function LiveMap({ patient, ambulance, patientLabel = 'You', ambulanceLabel = 'Ambulance' }: Props) {
  const html = useMemo(
    () => buildMapHtml(patient, ambulance, { patient: patientLabel, ambulance: ambulanceLabel }),
    [patient.latitude, patient.longitude, ambulance.latitude, ambulance.longitude, patientLabel, ambulanceLabel]
  )
  return React.createElement('iframe', {
    title: 'Live map',
    srcDoc: html,
    style: { border: 0, width: '100%', height: '100%' },
  })
}
