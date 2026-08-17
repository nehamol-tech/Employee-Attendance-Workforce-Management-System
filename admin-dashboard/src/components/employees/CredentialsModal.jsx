import { useEffect, useRef, useState } from "react";
import Modal from "../Modal";

// Shown exactly once, right after the backend generates a plaintext PIN
// (on employee creation or PIN reset) -- it is never retrievable again after
// this, so the copy affordance and the "won't be shown again" warning matter.
export default function CredentialsModal({ title, name, employeeCode, pin, onClose }) {
  const [copied, setCopied] = useState(false);
  const resetTimeoutRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(resetTimeoutRef.current);
  }, []);

  function handleCopy() {
    const text = employeeCode ? `Employee code: ${employeeCode}\nPIN: ${pin}` : `PIN: ${pin}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      clearTimeout(resetTimeoutRef.current);
      resetTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Modal title={title} onClose={onClose} width={420}>
      <p style={{ marginBottom: 12 }}>
        {name ? <strong>{name}</strong> : null}
        {name ? " — s" : "S"}hare this with the employee now. It will not be shown again.
      </p>

      <div className="credentials-box">
        {employeeCode && (
          <div className="credentials-row">
            <span className="credentials-label">Employee code</span>
            <span className="credentials-value">{employeeCode}</span>
          </div>
        )}
        <div className="credentials-row">
          <span className="credentials-label">PIN</span>
          <span className="credentials-value">{pin}</span>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={handleCopy}>
          {copied ? "Copied!" : "Copy"}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
