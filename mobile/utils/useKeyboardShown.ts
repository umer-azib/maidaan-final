import { useEffect, useRef } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Runs when the keyboard has opened and the screen has made room for it. Gets the keyboard's top edge. */
export function useKeyboardShown(run: (keyboardTop: number) => void): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      clearTimeout(timer);
      timer = setTimeout(() => latest.current(event.endCoordinates.screenY), 120);
    });
    return () => {
      clearTimeout(timer);
      shown.remove();
    };
  }, []);
}
