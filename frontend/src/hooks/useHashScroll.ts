import { useEffect } from 'react';
import { useLocation } from 'react-router';

const NAVBAR_OFFSET = 90;

export function useHashScroll() {
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) return;
    const sectionId = location.hash.slice(1);
    if (!sectionId) return;

    const timeoutId = window.setTimeout(() => {
      const target = document.getElementById(sectionId);
      if (!target) return;
      const targetTop = target.getBoundingClientRect().top + window.scrollY - NAVBAR_OFFSET;
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [location.hash]);
}
