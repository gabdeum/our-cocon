import { useEffect, useRef } from 'react';
import type { PickedPhoto } from './recipe-photo';

/**
 * Pictures pasted with the keyboard (web) while a form is open: `listen` is lib/pasted-photo.ts's
 * onPhotoPasted. Listens once, whatever is rendered; what's pasted goes to the latest `take`.
 */
export function usePastedPhoto(listen: ((use: (photo: PickedPhoto) => void) => () => void) | undefined, take: (photo: PickedPhoto) => void) {
  const first = useRef(listen);
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  });
  useEffect(() => first.current?.((photo) => latest.current(photo)), []);
}
