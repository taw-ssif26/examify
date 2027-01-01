"use client";

import { Fragment, useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

export function Reveal({ children, className = "", delay = 0, y = 24 }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 1, y }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function SectionHeading({ eyebrow, title, copy, className = "" }) {
  return (
    <div className={`section-heading ${className}`}>
      {eyebrow && <div className="eyebrow"><span />{eyebrow}</div>}
      <h2>{title}</h2>
      {copy && <p>{copy}</p>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, className = "" }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll(focusableSelector) || [])
      .filter((element) => element.getAttribute("aria-hidden") !== "true");

    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => (focusable()[0] || dialogRef.current)?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} tabIndex={-1} className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-topline">
          <span className="modal-kicker">EKJAM / DETAIL</span>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </div>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

export function StatusMessage({ children, tone = "error" }) {
  if (!children) return null;
  return <div className={`status-message ${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function LoadingBlock({ label = "Loading your workspace" }) {
  return (
    <div className="loading-block" aria-live="polite">
      <span className="loading-orbit" />
      <span>{label}</span>
    </div>
  );
}

/** Numbered pagination shared by client- and server-paginated catalogs. */
export function Pagination({ page = 1, pages = 1, total, onPage, label = "Pagination" }) {
  const pageCount = Math.max(1, Number(pages) || 1);
  const current = Math.min(pageCount, Math.max(1, Number(page) || 1));
  if (pageCount <= 1) return null;
  const numbers = [...new Set([1, current - 1, current, current + 1, pageCount]
    .filter((number) => number >= 1 && number <= pageCount))].sort((a, b) => a - b);
  const go = (next) => onPage?.(Math.min(pageCount, Math.max(1, next)));
  return <nav className="pagination" aria-label={label}>
    <button type="button" disabled={current === 1} onClick={() => go(current - 1)}>Previous</button>
    <div className="pagination-numbers">{numbers.map((number, index) => <Fragment key={number}>
      {index > 0 && number - numbers[index - 1] > 1 && <span className="pagination-ellipsis" aria-hidden="true">…</span>}
      <button type="button" className={number === current ? "active" : ""} aria-label={`Page ${number}`} aria-current={number === current ? "page" : undefined} onClick={() => go(number)}>{number}</button>
    </Fragment>)}</div>
    <button type="button" disabled={current === pageCount} onClick={() => go(current + 1)}>Next</button>
    <span className="pagination-status" aria-live="polite" aria-atomic="true">Page {current} of {pageCount}{total != null ? ` · ${total} records` : ""}</span>
  </nav>;
}

/** Accessible placeholder content shown while catalog or ranking data loads. */
export function DataSkeleton({ variant = "cards", count = 6, label = "Loading data" }) {
  const items = Array.from({ length: Math.max(1, Math.min(12, Number(count) || 1)) }, (_, index) => index);
  if (variant === "table") return <div className="skeleton-table" role="status" aria-live="polite" aria-busy="true" aria-label={label}>
    <span className="sr-only">{label}</span>
    {items.map((item) => <div className="skeleton-table-row" key={item} aria-hidden="true"><span className="skeleton skeleton-rank" /><span className="skeleton skeleton-name" /><span className="skeleton skeleton-cell" /><span className="skeleton skeleton-cell" /><span className="skeleton skeleton-cell" /></div>)}
  </div>;
  return <div className={`skeleton-grid ${variant === "list" ? "skeleton-list" : ""}`} role="status" aria-live="polite" aria-busy="true" aria-label={label}>
    <span className="sr-only">{label}</span>
    {items.map((item) => <div className="skeleton-card" key={item} aria-hidden="true"><span className="skeleton skeleton-art" /><span className="skeleton skeleton-title" /><span className="skeleton skeleton-copy" /><span className="skeleton skeleton-meta" /></div>)}
  </div>;
}

/** Festive greeting is visible when the New Year 2027 theme is active. */
export function NewYearBanner() {
  return <div className="new-year-banner" role="status"><span aria-hidden="true">✦</span><div><strong>Happy New Year 2027</strong><span>A fresh year for ambitious minds.</span></div><span aria-hidden="true">✦</span></div>;
}
