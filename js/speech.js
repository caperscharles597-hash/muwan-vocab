import { cleanExampleForSpeech } from './parser.js';

/**
 * Web Speech API manager with iOS Safari first-tap audio unlock
 * and en-US / en-GB voice preference handling.
 */

let audioUnlocked = false;
let cachedVoices = [];
let activeSpeakTimer = null;

const PREFERRED_VOICES = {
  'en-US': ['Samantha', 'Ava', 'Nicky', 'Aaron', 'Alex', 'Allison', 'Google US English'],
  'en-GB': ['Daniel', 'Martha', 'Arthur', 'Serena', 'Oliver', 'Kate', 'Google UK English'],
};

function loadVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices && voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

/**
 * Select the best available voice for the requested accent ('en-US' or 'en-GB').
 * @param {'en-US'|'en-GB'} accent
 * @returns {SpeechSynthesisVoice|null}
 */
function pickVoice(accent) {
  const voices = loadVoices();
  if (!voices.length) return null;

  const targetLang = accent.toLowerCase();
  const preferredNames = PREFERRED_VOICES[accent] || [];

  // 1. Prefer known high-quality Apple / system voices matching exact locale
  for (const name of preferredNames) {
    const match = voices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith(targetLang) &&
        v.name.toLowerCase().includes(name.toLowerCase())
    );
    if (match) return match;
  }

  // 2. Any local service voice matching exact locale
  const localExact = voices.find(
    (v) => v.localService && v.lang.toLowerCase().replace('_', '-') === targetLang
  );
  if (localExact) return localExact;

  // 3. Any voice matching exact locale
  const anyExact = voices.find((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(targetLang)
  );
  if (anyExact) return anyExact;

  // 4. Fallback to any English voice
  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
}

/**
 * Unlock iOS Safari audio & speechSynthesis on the very first user gesture.
 */
export function initSpeechUnlock() {
  if (typeof window === 'undefined') return;

  if ('speechSynthesis' in window) {
    loadVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  const unlockHandler = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;

    // 1. Unlock Web Audio API session on iOS Safari
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start(0);
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        setTimeout(() => {
          ctx.close().catch(() => {});
        }, 200);
      }
    } catch {
      // Ignore AudioContext restriction errors
    }

    // 2. Prime SpeechSynthesis queue with silent utterance
    try {
      if ('speechSynthesis' in window) {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        const prime = new SpeechSynthesisUtterance('');
        prime.volume = 0;
        prime.lang = 'en-US';
        window.speechSynthesis.speak(prime);
      }
    } catch {
      // Ignore speech prime error
    }

    document.removeEventListener('touchstart', unlockHandler, true);
    document.removeEventListener('pointerdown', unlockHandler, true);
    document.removeEventListener('click', unlockHandler, true);
  };

  document.addEventListener('touchstart', unlockHandler, { capture: true, passive: true });
  document.addEventListener('pointerdown', unlockHandler, { capture: true, passive: true });
  document.addEventListener('click', unlockHandler, { capture: true, passive: true });
}

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking() {
  if (activeSpeakTimer) {
    clearTimeout(activeSpeakTimer);
    activeSpeakTimer = null;
  }
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

/**
 * Speak English word or example sentence using Web Speech API.
 * @param {string} rawText
 * @param {object} [options]
 * @param {'en-US'|'en-GB'} [options.accent='en-US']
 * @param {number} [options.rate=0.95]
 * @param {boolean} [options.isExample=false]
 * @param {Function} [options.onStart]
 * @param {Function} [options.onEnd]
 * @param {Function} [options.onError]
 * @returns {boolean}
 */
export function speakText(
  rawText,
  { accent = 'en-US', rate = 0.95, isExample = false, onStart, onEnd, onError } = {}
) {
  if (!isSpeechSupported()) {
    onError?.('当前浏览器不支持语音朗读');
    return false;
  }

  const text = isExample ? cleanExampleForSpeech(rawText) : String(rawText || '').trim();
  if (!text) {
    onEnd?.();
    return false;
  }

  const synth = window.speechSynthesis;
  const wasSpeaking = synth.speaking || synth.pending;

  if (activeSpeakTimer) {
    clearTimeout(activeSpeakTimer);
    activeSpeakTimer = null;
  }

  try {
    if (synth.paused) {
      synth.resume();
    }
    synth.cancel();
  } catch {
    // Ignore cancel errors
  }

  const dispatchSpeak = () => {
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = accent;
      utterance.rate = rate;
      utterance.pitch = 1.0;

      const voice = pickVoice(accent);
      if (voice) {
        utterance.voice = voice;
      }

      // Keep strong reference to prevent iOS Safari garbage collection mid-speech
      window.__venrinActiveUtterance = utterance;

      utterance.onstart = () => {
        onStart?.();
      };
      utterance.onend = () => {
        if (window.__venrinActiveUtterance === utterance) {
          window.__venrinActiveUtterance = null;
        }
        onEnd?.();
      };
      utterance.onerror = (ev) => {
        if (window.__venrinActiveUtterance === utterance) {
          window.__venrinActiveUtterance = null;
        }
        // 'canceled' / 'interrupted' happens normally when user clicks next quickly
        if (ev?.error === 'canceled' || ev?.error === 'interrupted') {
          onEnd?.();
          return;
        }
        onError?.(ev?.error || '朗读失败');
      };

      if (synth.paused) {
        synth.resume();
      }
      synth.speak(utterance);
    } catch (err) {
      onError?.(err?.message || '朗读异常');
    }
  };

  // On iOS Safari, speaking synchronously right after cancel() can occasionally drop the utterance
  if (wasSpeaking) {
    activeSpeakTimer = setTimeout(dispatchSpeak, 25);
  } else {
    dispatchSpeak();
  }

  return true;
}
