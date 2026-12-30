import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { InAppNotification } from '../services/notificationService';

const KEY = 'maidaan_browser_alerts';
export type AlertStatus = 'unsupported' | 'off' | 'on' | 'blocked';
const supported = () => Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window;

export async function alertStatus(): Promise<AlertStatus> {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await AsyncStorage.getItem(KEY)) === 'on' ? 'on' : 'off';
}

/** Call this only from the Enable button, so the browser never asks out of the blue. */
export async function enableAlerts(): Promise<AlertStatus> {
  if (!supported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission === 'granted') await AsyncStorage.setItem(KEY, 'on');
  return alertStatus();
}

export async function disableAlerts(): Promise<AlertStatus> {
  await AsyncStorage.removeItem(KEY);
  return alertStatus();
}

/** Shows a system alert when the site is open but not the window in use. */
export async function showAlert(item: InAppNotification, onOpen: () => void): Promise<void> {
  if ((await alertStatus()) !== 'on' || (!document.hidden && document.hasFocus())) return;
  try {
    // The same tag replaces the last alert for a chat instead of stacking another.
    const alert = new Notification(item.title, { body: item.message, tag: item.roomId || item.id });
    alert.onclick = () => {
      window.focus();
      alert.close();
      onOpen();
    };
  } catch {
    // Some mobile browsers only allow alerts from a service worker. The in-app banner still shows.
  }
}
