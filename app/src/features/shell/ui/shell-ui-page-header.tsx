import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import { Text, View } from 'react-native'

export function ShellUiPageHeader({
  description = null,
  icon = null,
  title,
}: {
  description?: ReactNode | string
  icon?: ReactNode
  title: string
}) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-3">
        {icon}
        <Text
          className="flex-1 text-3xl text-foreground"
          style={{ fontFamily: 'sans-serif-condensed', fontWeight: '700' }}
        >
          {title}
        </Text>
      </View>
      {typeof description === 'string' ? (
        <Text className="text-base leading-6 text-muted">{description}</Text>
      ) : (
        description
      )}
    </View>
  )
}

export function ShellUiHeaderTitle({
  foregroundColor,
  icon,
  tintColor,
  title,
}: {
  foregroundColor: string
  icon: ComponentProps<typeof Ionicons>['name']
  tintColor: string
  title: string
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
      <Ionicons color={tintColor} name={icon} size={22} />
      {/* Roboto Condensed, the app's display face (see DISPLAY in mecha-ui). */}
      <Text style={{ color: foregroundColor, fontFamily: 'sans-serif-condensed', fontSize: 22, fontWeight: '700' }}>
        {title}
      </Text>
    </View>
  )
}
