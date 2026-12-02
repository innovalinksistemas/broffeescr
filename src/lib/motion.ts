import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Aparición suave al hacer scroll para elementos con [data-reveal] (o los hijos de [data-reveal-stagger]).
 * Una sola vez y con poco desplazamiento. Sin JS o con "reducir movimiento" el contenido se ve normal.
 */
export function initReveals(root: ParentNode = document) {
  if (prefersReducedMotion()) return;
  const base = { opacity: 0, y: 16, duration: 0.7, ease: 'power2.out' };

  root.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
    gsap.from(el, { ...base, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  });
  root.querySelectorAll<HTMLElement>('[data-reveal-stagger]').forEach((el) => {
    gsap.from(el.children, { ...base, stagger: 0.08, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  });
}
