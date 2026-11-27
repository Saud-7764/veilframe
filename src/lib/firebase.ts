import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
};

const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_V3_SITE_KEY ?? '';

export const isCloudConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let cachedApp: FirebaseApp | null = null;
let cachedAppCheck: AppCheck | null = null;
let cachedAi: AI | null = null;

export function getAiClient(): AI | null {
  if (!isCloudConfigured) return null;

  if (!cachedApp) {
    cachedApp = initializeApp(firebaseConfig);
  }

  if (
    !cachedAppCheck &&
    recaptchaSiteKey &&
    typeof window !== 'undefined'
  ) {
    if (
      import.meta.env.DEV &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }

    cachedAppCheck = initializeAppCheck(cachedApp, {
      provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  if (!cachedAi) {
    cachedAi = getAI(cachedApp, {
      backend: new GoogleAIBackend(),
      useLimitedUseAppCheckTokens: true,
    });
  }

  return cachedAi;
}

export async function detectNanoAvailability(): Promise<
  'available' | 'downloadable' | 'downloading' | 'unavailable'
> {
  try {
    if (typeof LanguageModel === 'undefined' || typeof LanguageModel.availability !== 'function') {
      return 'unavailable';
    }
    return await LanguageModel.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });
  } catch {
    return 'unavailable';
  }
}
