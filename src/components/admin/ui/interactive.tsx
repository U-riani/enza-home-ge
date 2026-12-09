"use client";

import { useEffect, useId, useRef, useState, createContext, useContext, useCallback, type ReactNode, type KeyboardEvent } from "react";
import { AdminButton, AdminStatus, type AdminTone } from "./primitives";

/** Native modal: browser-managed top layer, inert background and focus trap. */
export function AdminDialog({ open, onDismiss, title, children, footer, drawer = false, dismissDisabled = false }: { open: boolean; onDismiss: () => void; title: string; children: ReactNode; footer?: ReactNode; drawer?: boolean; dismissDisabled?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    const dialog = ref.current;
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className={drawer ? "ad-dialog ad-dialog-drawer" : "ad-dialog"} aria-labelledby={titleId} aria-modal="true" onCancel={event => { event.preventDefault(); if (!dismissDisabled) onDismiss(); }}>
    <div className="ad-dialog-header"><h2 id={titleId}>{title}</h2><AdminButton icon="close" iconOnly variant="ghost" aria-label="დახურვა" disabled={dismissDisabled} onClick={onDismiss}/></div>
    <div className="ad-dialog-content">{children}</div>
    {footer && <div className="ad-dialog-footer">{footer}</div>}
  </dialog>;
}

type Tab = { id: string; label: ReactNode; content: ReactNode };
/** Panels stay mounted, so switching tabs cannot silently discard form drafts. */
export function AdminTabs({ tabs, defaultTab, label = "სექციები" }: { tabs: readonly Tab[]; defaultTab?: string; label?: string }) {
  const prefix = useId();
  const [selected, setSelected] = useState(defaultTab ?? tabs[0]?.id);
  const active = tabs.some(tab => tab.id === selected) ? selected : tabs[0]?.id;
  const refs = useRef(new Map<string, HTMLButtonElement>());
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!tabs.length) return;
    const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const target = tabs[next].id;
    setSelected(target);
    refs.current.get(target)?.focus();
  }
  return <div><div className="ad-tabs" role="tablist" aria-label={label}>{tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={prefix + "-tab-" + index} aria-controls={prefix + "-panel-" + index} aria-selected={active === tab.id} tabIndex={active === tab.id ? 0 : -1} className="ad-tab" ref={node => { if (node) refs.current.set(tab.id, node); else refs.current.delete(tab.id); }} onClick={() => setSelected(tab.id)} onKeyDown={event => keyboard(event,index)}>{tab.label}</button>)}</div>
    {tabs.map((tab,index) => <div key={tab.id} role="tabpanel" id={prefix + "-panel-" + index} aria-labelledby={prefix + "-tab-" + index} hidden={active !== tab.id} className="ad-panel">{tab.content}</div>)}
  </div>;
}

type Toast = { id: number; message: string; tone: AdminTone };
type Notify = (message: string, tone?: AdminTone) => void;
const ToastContext = createContext<Notify | null>(null);
const toneLabel: Record<AdminTone,string> = { neutral: "შეტყობინება", success: "წარმატება", warning: "ყურადღება", danger: "შეცდომა", info: "ინფორმაცია" };

/** One host for the signed-in admin shell. Errors remain until dismissed. */
export function AdminToasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const notify = useCallback<Notify>((message, tone = "info") => {
    const id = ++next.current;
    setToasts(old => [...old, { id, message, tone }]);
  }, []);
  const dismiss = (id: number) => setToasts(old => old.filter(t => t.id !== id));
  return <ToastContext value={notify}>{children}<div className="ad-toasts" aria-label="შეტყობინებები">{toasts.map(t => <div key={t.id} className="ad-toast"><div className="ad-toast-message" role={t.tone === "danger" ? "alert" : "status"}><AdminStatus tone={t.tone}>{toneLabel[t.tone]}</AdminStatus><p className="mt-1">{t.message}</p></div><AdminButton variant="ghost" icon="close" iconOnly aria-label="შეტყობინების დახურვა" onClick={() => dismiss(t.id)}/></div>)}</div></ToastContext>;
}
export function useAdminToast(): Notify {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useAdminToast must be used within AdminToasts");
  return notify;
}
