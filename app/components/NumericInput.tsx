'use client';

import { useState } from 'react';

interface NumericInputProps {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  title?: string;
  required?: boolean;
}

export default function NumericInput({
  name,
  defaultValue = '',
  placeholder,
  minLength,
  maxLength,
  pattern = '[0-9]+',
  title = 'Only numbers (0-9) are allowed',
  required,
}: NumericInputProps) {
  const [val, setVal] = useState(defaultValue);

  return (
    <input
      type="text"
      inputMode="numeric"
      name={name}
      value={val}
      minLength={minLength}
      maxLength={maxLength}
      pattern={pattern}
      title={title}
      placeholder={placeholder}
      required={required}
      onChange={(e) => setVal(e.target.value.replace(/\D+/g, ''))}
    />
  );
}
