'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';

export default function LogoutLink() {
  const [open, setOpen] = useState(false);

  const modal =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="popup-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="popup-card" style={{ maxWidth: 380 }}>
              <h2>Confirm Logout</h2>
              <p className="muted" style={{ margin: '0 0 18px' }}>
                Are you sure you want to log out of your account?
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
                <a
                  href="/logout"
                  className="btn danger"
                  style={{
                    marginTop: 0,
                    flex: 1,
                    padding: '10px 16px',
                    fontSize: 14,
                  }}
                >
                  Logout
                </a>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <a
        href="/logout"
        onClick={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
      >
        Logout
      </a>
      {modal}
    </>
  );
}
