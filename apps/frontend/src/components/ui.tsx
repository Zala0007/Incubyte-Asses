import { useEffect, useId, useRef, type ReactNode } from "react";
import { CircleAlert, LoaderCircle, Ticket, X } from "lucide-react";
import { Link } from "react-router-dom";

export function Brand({ to = "/" }: { to?: string }) {
  return (
    <Link className="brand" to={to} aria-label="Frontrow home">
      <span className="brand-icon">
        <Ticket size={20} strokeWidth={2.6} aria-hidden />
      </span>
      frontrow<span className="brand-period">.</span>
    </Link>
  );
}

export function Modal({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) {
          const box = ref.current.getBoundingClientRect();
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="error-notice">
      <CircleAlert size={17} aria-hidden /> <span>{children}</span>
    </div>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="empty-panel" role="status">
      <LoaderCircle className="animate-spin" size={24} aria-hidden />
      {children}
    </div>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty-panel">
      <Ticket size={31} aria-hidden />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
