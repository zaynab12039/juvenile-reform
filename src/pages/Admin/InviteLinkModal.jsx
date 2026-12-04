import { useState } from 'react';
import Modal from '../../components/Modal.jsx';

// Shown once after creating an account or asking for a new link: only its hash is stored.
export default function InviteLinkModal({ invite, onClose }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}${invite.url}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal title="Sign-in link" onClose={onClose} footer={<button type="button" className="btn btn--primary" onClick={onClose}>Done</button>}>
      <p style={{ margin: 0 }}>
        Send this link to <strong>{invite.name}</strong>. They choose their own password with it.
        It works once and expires in {invite.hours} hours.
      </p>
      <div className="stack" style={{ gap: 8 }}>
        <input readOnly value={url} onFocus={(e) => e.target.select()} className="mono" aria-label="Sign-in link" />
        <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Email delivery is simulated in this project. The link is shown only now: if it is lost, ask for a new one.
      </p>
    </Modal>
  );
}
