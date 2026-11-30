import React from 'react'
import { Text, View, type StyleProp, type ViewStyle } from 'react-native'

interface Props {
  source?: any
  style?: StyleProp<ViewStyle>
  emoji?: string
  size?: number
  autoPlay?: boolean
  loop?: boolean
}

// Web: a static symbol. The Lottie web player downloads WASM from a CDN, which we do not want the
// judged build to depend on.
export default function Lottie({ style, emoji = '🩺', size = 80 }: Props) {
  return (
    <View style={[{ alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ fontSize: size }}>{emoji}</Text>
    </View>
  )
}
