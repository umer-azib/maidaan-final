import AsyncStorage from '@react-native-async-storage/async-storage';

/** Assistant chats are saved in the account. Logging out deletes the copies on this device. */
export async function clearAssistantCopies(): Promise<void> {
  const saved = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('maidaan.assistant-'));
  if (saved.length) await AsyncStorage.multiRemove(saved);
}
