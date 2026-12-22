'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Looks for new messages every few seconds, only while the page is on screen. */
export function KeepFresh({ seconds = 4 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
