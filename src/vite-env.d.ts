/// <reference types="vite/client" />

declare global {
  interface Window {
    FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string;
  }

  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;

  interface LanguageModelStatic {
    availability(options?: {
      expectedInputs?: Array<{ type: 'text' | 'image' | 'audio'; languages?: string[] }>;
      expectedOutputs?: Array<{ type: 'text'; languages?: string[] }>;
    }): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  }

  var LanguageModel: LanguageModelStatic | undefined;
}

export {};
