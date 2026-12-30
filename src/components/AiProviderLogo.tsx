import React from 'react';
import { AiProvider } from '../types';

export interface AiProviderMeta {
  id: AiProvider;
  name: string;
  shortName: string;
  hostHint: string;
  keyPlaceholder: string;
}

export const AI_PROVIDER_OPTIONS: AiProviderMeta[] = [
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT API)',
    shortName: 'OpenAI',
    hostHint: 'api.openai.com',
    keyPlaceholder: 'sk-proj-...'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    shortName: 'DeepSeek',
    hostHint: 'api.deepseek.com',
    keyPlaceholder: 'sk-...'
  },
  {
    id: 'gemini',
    name: 'Google Gemini API',
    shortName: 'Gemini',
    hostHint: 'generativelanguage.googleapis.com',
    keyPlaceholder: 'AIza...'
  },
  {
    id: 'azure',
    name: 'Azure OpenAI (corporativo)',
    shortName: 'Azure OpenAI',
    hostHint: 'Endpoint HTTPS corporativo',
    keyPlaceholder: 'Tu clave de Azure OpenAI...'
  }
];

export function getAiProviderMeta(provider: AiProvider): AiProviderMeta {
  return AI_PROVIDER_OPTIONS.find((p) => p.id === provider) || AI_PROVIDER_OPTIONS[0];
}

interface AiProviderLogoProps {
  provider: AiProvider;
  className?: string;
}

/**
 * Pure inline SVG vector brand marks for each supported AI provider (0 emojis).
 */
export const AiProviderLogo: React.FC<AiProviderLogoProps> = ({
  provider,
  className = 'w-4 h-4'
}) => {
  switch (provider) {
    case 'openai':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M11.96 2.5a4.8 4.8 0 0 1 4.24 2.54 4.8 4.8 0 0 1 4.94 6.72 4.8 4.8 0 0 1-1.92 6.84 4.8 4.8 0 0 1-6.98 2.9 4.8 4.8 0 0 1-7.08-2.46 4.8 4.8 0 0 1-2.2-6.74 4.8 4.8 0 0 1 4.74-7.24A4.8 4.8 0 0 1 11.96 2.5Z"
            stroke="#10A37F"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <polygon
            points="12,8.4 15.1,10.2 15.1,13.8 12,15.6 8.9,13.8 8.9,10.2"
            stroke="#10A37F"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M12 8.4V3.4M15.1 10.2l4.2-2.4M15.1 13.8l4.2 2.4M12 15.6v5M8.9 13.8l-4.2 2.4M8.9 10.2L4.7 7.8"
            stroke="#10A37F"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'deepseek':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.2 13.4c.5-4.3 3.9-7.4 8.3-7.4 2.7 0 4.8 1.2 6.1 2.9.6-.8 1.6-1.3 2.7-1.4-.3 1.7-.9 3-2 3.9.2.6.3 1.3.3 2 0 4.1-3.3 7.1-8 7.1-4.2 0-7.7-2.8-7.4-7.1Z"
            fill="#4D6BFE"
            fillOpacity="0.18"
            stroke="#60A5FA"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 14.2c1.4 1.3 3.3 1.9 5.3 1.6 1.5-.2 2.8-.9 3.6-1.9"
            stroke="#60A5FA"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="10.2" cy="11.1" r="1.25" fill="#93C5FD" />
        </svg>
      );

    case 'gemini':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="helpersql-gemini-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="55%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#34D399" />
            </linearGradient>
          </defs>
          <path
            d="M12 2.5C12.7 7.8 16.2 11.3 21.5 12C16.2 12.7 12.7 16.2 12 21.5C11.3 16.2 7.8 12.7 2.5 12C7.8 11.3 11.3 7.8 12 2.5Z"
            fill="url(#helpersql-gemini-grad)"
          />
        </svg>
      );

    case 'azure':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M10.4 4.2 3.2 18.8h4.5l4.8-10.1-2.1-4.5Z"
            fill="#38BDF8"
            fillOpacity="0.28"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M13.2 5.4 9.5 14.3l4.6 4.5h6.7L13.2 5.4Z"
            fill="#0284C7"
            fillOpacity="0.32"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};
