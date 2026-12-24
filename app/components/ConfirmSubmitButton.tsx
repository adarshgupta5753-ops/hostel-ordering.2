'use client';

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ConfirmSubmitButtonProps {
  message: string;
  className: string;
  children: React.ReactNode;
}

export default function ConfirmSubmitButton({
  message,
  className,
  children,
}: ConfirmSubmitButtonProps) {
  const [open, setOpen] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const modal =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="popup-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="popup-card" style={{ maxWidth: 400 }}>
              <h2>Confirm Action</h2>
              <p className="muted" style={{ margin: '0 0 18px' }}>
                {message}
              </p>
              <div className="actions-row" style={{ marginTop: 0 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginTop: 0, flex: 1 }}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={className}
                  style={{
                    marginTop: 0,
                    flex: 1,
                    padding: '10px 16px',
                    fontSize: 14,
                  }}
                  onClick={() => {
                    setOpen(false);
                    submitRef.current?.click();
                  }}
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="submit"
        ref={submitRef}
        style={{ display: 'none' }}
        aria-hidden="true"
      />
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {modal}
    </>
  );
}
