import React from 'react'
import LottieView from 'lottie-react-native'
import type { StyleProp, ViewStyle } from 'react-native'

interface Props {
  source: any
  style?: StyleProp<ViewStyle>
  emoji?: string // used by the web build instead of the animation
  size?: number
  autoPlay?: boolean
  loop?: boolean
}

// Phones: the Lottie animation.
export default function Lottie({ source, style }: Props) {
  return <LottieView source={source} autoPlay loop style={style} />
}
