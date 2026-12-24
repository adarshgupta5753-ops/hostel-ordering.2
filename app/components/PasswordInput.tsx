'use client';

import { useState } from 'react';

interface PasswordInputProps {
  name: string;
  placeholder?: string;
  minLength?: number;
  required?: boolean;
}

export default function PasswordInput({
  name,
  placeholder,
  minLength,
  required,
}: PasswordInputProps) {
  const [show, setShow] = useState(false);

  return (
    <div className="password-wrap">
      <input
        type={show ? 'text' : 'password'}
        name={name}
        minLength={minLength}
        placeholder={placeholder}
        required={required}
      />
      <button
        type="button"
        className="password-toggle"
        aria-label={show ? 'Hide password' : 'Show password'}
        onClick={() => setShow((prev) => !prev)}
      >
        {show ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}
