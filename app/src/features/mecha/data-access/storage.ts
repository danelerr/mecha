import { createMMKV } from 'react-native-mmkv'

// What the app keeps on the phone: whether the welcome was seen, and the theme picked.
export const storage = createMMKV({ id: 'mecha' })
