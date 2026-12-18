import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { animate, inView } from 'motion';
import { animate as animeAnimate } from 'animejs';

gsap.registerPlugin(ScrollTrigger);

export const reduceMotion =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis = null;
if (!reduceMotion) {
  lenis = new Lenis({
    duration: 0.95,
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);
}

window.addEventListener('load', () => ScrollTrigger.refresh());
if (document.fonts?.ready) {
  document.fonts.ready.then(() => ScrollTrigger.refresh()).catch(() => {});
}

export function scrollToTop(immediate = true) {
  if (lenis) {
    lenis.scrollTo(0, { immediate, force: true });
    return;
  }
  window.scrollTo({ top: 0, behavior: immediate || reduceMotion ? 'auto' : 'smooth' });
}

export function restoreScroll(y) {
  const target = Math.max(0, Number(y) || 0);
  if (lenis) {
    lenis.scrollTo(target, { immediate: true, force: true });
  } else {
    window.scrollTo(0, target);
  }
}

export function scrollToElement(target, offset = -16) {
  if (!target) return;
  if (lenis) {
    lenis.scrollTo(target, { offset, duration: 0.85, force: true });
    return;
  }
  target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

export function stopScroll() {
  lenis?.stop();
}

export function startScroll() {
  lenis?.start();
}

export function refreshScroll() {
  ScrollTrigger.refresh();
}

export function killScrollTriggers() {
  ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
}

export function revealElements(elements) {
  if (reduceMotion || !elements || !elements.length) return () => {};
  const stops = [];
  Array.from(elements).forEach((el) => {
    const stop = inView(
      el,
      () => {
        animate(
          el,
          { opacity: [0, 1], y: [22, 0] },
          { duration: 0.55, ease: [0.22, 1, 0.36, 1] }
        );
        return () => {};
      },
      { amount: 0.12 }
    );
    if (typeof stop === 'function') stops.push(stop);
  });
  return () => {
    stops.forEach((stop) => {
      try {
        stop();
      } catch {
        /* ignore */
      }
    });
  };
}

export function animateModalIn(backdrop, modal) {
  if (reduceMotion) return;
  if (backdrop) {
    animate(backdrop, { opacity: [0, 1] }, { duration: 0.2, ease: 'easeOut' });
  }
  if (modal) {
    animate(
      modal,
      { opacity: [0, 1], y: [24, 0], scale: [0.98, 1] },
      { duration: 0.32, ease: [0.22, 1, 0.36, 1] }
    );
  }
}

export function animateToastIn(el) {
  if (reduceMotion) return;
  animate(
    el,
    { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
    { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
  );
}

export function setupHeroScroll() {
  if (reduceMotion) return () => {};
  const hero = document.querySelector('.hero');
  if (!hero) return () => {};
  const ctx = gsap.context(() => {
    const orbs = hero.querySelector('.hero-orbs');
    if (orbs) {
      gsap.to(orbs, {
        yPercent: 24,
        ease: 'none',
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          scrub: 0.6,
        },
      });
    }
    const content = hero.querySelector('.hero-content');
    if (content) {
      gsap.to(content, {
        y: -14,
        ease: 'none',
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8,
        },
      });
    }
  }, hero);
  return () => ctx.revert();
}

export function runCounters(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    if (!Number.isFinite(target)) return;
    if (reduceMotion) {
      el.textContent = String(target);
      return;
    }
    const counter = { value: 0 };
    el.textContent = '0';
    animeAnimate(counter, {
      value: target,
      duration: 900,
      ease: 'outExpo',
      onUpdate: () => {
        el.textContent = String(Math.round(counter.value));
      },
    });
  });
}
