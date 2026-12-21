import React from 'react';
import { Languages } from 'lucide-react';

export const WHATSAPP_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'mr', label: 'मराठी' }
];

/**
 * Responsive segmented-control language selector for WhatsApp message modals.
 * Matches the LeopardX Gyms orange and green UI theme.
 */
export const WhatsAppLanguageSelector = ({
  value = 'en',
  onChange,
  label = 'Message Language'
}) => {
  return (
    <div>
      <label
        className="input-label"
        style={{
          marginBottom: 8,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6
        }}
      >
        <Languages size={14} color="#FF6B00" />
        <span>{label}</span>
      </label>
      <div
        role="group"
        aria-label={label}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: 'var(--bg-surface-elevated)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        {WHATSAPP_LANGUAGES.map((lang) => {
          const isActive = value === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange?.(lang.code)}
              style={{
                padding: '7px 10px',
                borderRadius: 9,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                border: isActive
                  ? '1px solid rgba(255, 107, 0, 0.45)'
                  : '1px solid transparent',
                background: isActive
                  ? 'linear-gradient(135deg, rgba(255, 107, 0, 0.16) 0%, rgba(22, 163, 74, 0.12) 100%)'
                  : 'transparent',
                color: isActive ? '#FF6B00' : 'var(--text-secondary)',
                boxShadow: isActive ? '0 1px 4px rgba(255, 107, 0, 0.12)' : 'none',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {lang.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default WhatsAppLanguageSelector;
