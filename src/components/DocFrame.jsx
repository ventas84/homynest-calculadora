import { useState, useEffect, useRef } from "react";
import { P } from "../data/constants";

// Las animaciones .reveal del documento dependen de un script que no corre en el iframe (sandbox sin scripts).
const FIX_ID = "hn-doc-fix";
const FIX_CSS = `<style id="${FIX_ID}">.reveal{opacity:1!important;transform:none!important}</style>`;

export default function DocFrame({ html, editing, frameRef }) {
  const [height, setHeight] = useState(700);
  const observer = useRef(null);
  const fit = () => {
    const d = frameRef.current?.contentDocument;
    if (d?.body) setHeight(d.body.scrollHeight + 4);
  };
  const onLoad = () => {
    const d = frameRef.current?.contentDocument;
    if (!d) return;
    if (!d.getElementById(FIX_ID)) d.head.insertAdjacentHTML("beforeend", FIX_CSS);
    // min-height:100vh del documento haría crecer el iframe sin fin al ajustar su altura.
    d.body.style.minHeight = "0";
    d.designMode = editing ? "on" : "off";
    observer.current?.disconnect();
    observer.current = new ResizeObserver(fit);
    observer.current.observe(d.body);
    fit();
  };
  useEffect(() => () => observer.current?.disconnect(), []);
  useEffect(() => {
    const d = frameRef.current?.contentDocument;
    if (d && d.readyState === "complete") d.designMode = editing ? "on" : "off";
  }, [editing]);
  return (
    <iframe
      ref={frameRef}
      title="documento"
      srcDoc={html}
      onLoad={onLoad}
      sandbox="allow-same-origin allow-modals"
      style={{
        width: "100%", height, border: `1px solid ${P.border}`, borderRadius: 8, background: "#fff", display: "block",
        outline: editing ? `3px solid ${P.accent}` : "none", outlineOffset: 2,
      }}
    />
  );
}

export function serializarDocumento(frame) {
  const d = frame.contentDocument;
  d.getElementById(FIX_ID)?.remove();
  return "<!DOCTYPE html>\n" + d.documentElement.outerHTML;
}
