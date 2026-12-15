'use client';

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
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) {
          e.preventDefault();
        }
      }}
    >
      {children}
    </button>
  );
}
