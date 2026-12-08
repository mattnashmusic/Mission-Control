"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

// A form button that shows it's working ("Drafting…") and locks the form meanwhile.
export default function SubmitButton({
  action,
  children,
  busy,
  className,
}: {
  action: (formData: FormData) => void | Promise<void>;
  children: ReactNode;
  busy: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  const [clicked, setClicked] = useState(false);
  useEffect(() => {
    if (!pending) setClicked(false);
  }, [pending]);
  return (
    <button formAction={action} onClick={() => setClicked(true)} disabled={pending} className={`${className} disabled:opacity-60`}>
      {pending && clicked ? busy : children}
    </button>
  );
}
