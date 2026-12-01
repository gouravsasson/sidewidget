import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, Lock, MessageCircle, QrCode, RefreshCw } from "lucide-react";
import { get, post } from "./api";
import { btn } from "./styles";

const PATH = "/api/copilot/panel/setup/whatsapp-store/";
//: While a QR is on screen and not yet scanned, poll for the next one / for login.
const POLL_MS = 4000;

interface LinkStatus {
  connected?: boolean;
  logged_in?: boolean;
  qr_pending?: boolean;
  qr_image?: string;
  number?: string;
  error?: "key_refused" | "unreachable" | "reconnect";
}

interface State {
  in_plan: boolean;
  can_edit: boolean;
  connected: boolean;
  enabled?: boolean;
  number?: string;
  receiving?: boolean;
  last_message_at?: string | null;
  status?: LinkStatus;
}

const STATUS_ERRORS: Record<NonNullable<LinkStatus["error"]>, string> = {
  key_refused: "WhatsAppX stopped accepting this workspace's key. Reconnect below.",
  unreachable: "Couldn't reach WhatsAppX just now. Try again in a minute.",
  reconnect: "This workspace needs reconnecting.",
};

function linkLine(s: LinkStatus | undefined): { ok: boolean; text: string } | null {
  if (!s) return null;
  if (s.error) return { ok: false, text: STATUS_ERRORS[s.error] };
  if (s.connected && s.logged_in) return { ok: true, text: "Your WhatsApp number is linked." };
  return null;
}

/**
 * The store's own WhatsApp number, on which customers find products, get a checkout link
 * and ask where their order is. Snowie makes the store's WhatsAppX workspace itself (the
 * partner API): the owner only scans a QR code here, in WhatsApp's own "Linked devices" —
 * nobody ever visits whatsappx.si.
 */
export default function StoreWhatsApp() {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const polling = useRef(false);

  useEffect(() => {
    get<State>(`${PATH}?check=1`)
      .then(({ status, data }) => (status === 200 ? setState(data) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  // While linked but not yet scanned, keep the QR fresh (WhatsApp rotates it) and notice a scan.
  useEffect(() => {
    const waiting = state?.connected && state.status && !state.status.logged_in && !state.status.error;
    if (!waiting) return;
    const id = window.setInterval(() => {
      if (polling.current) return;
      polling.current = true;
      post<State>(PATH, { check: true })
        .then(({ status, data }) => status === 200 && setState(data))
        .catch(() => undefined)
        .finally(() => {
          polling.current = false;
        });
    }, POLL_MS);
    return () => window.clearInterval(id);
    // Only these fields should restart the poll; the rest of ``status`` (the QR image) changes
    // every tick on purpose and must not tear the interval down each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.connected, state?.status?.logged_in, state?.status?.error]);

  const send = async (body: object) => {
    setBusy(true);
    setError("");
    try {
      const { status, data } = await post<State & { detail?: string }>(PATH, body);
      if (status === 200) {
        setState(data);
        setConfirmRemove(false);
      } else {
        setError(data.detail || "That didn't work. Try again.");
      }
    } catch {
      setError("Could not reach Snowie.");
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <p className="text-sm text-slate-600">Store WhatsApp settings could not be loaded.</p>;
  if (!state) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-600">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Loading store WhatsApp…
      </p>
    );
  }

  const edit = state.can_edit && state.in_plan && !busy;
  const link = linkLine(state.status);
  const qrImage = state.status?.qr_image;

  return (
    <section aria-label="Customers order on WhatsApp" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
      <div className="mb-3 flex items-start gap-3">
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
          <MessageCircle className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            Customers order on WhatsApp
            {!state.in_plan && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                <Lock aria-hidden className="h-3 w-3" /> Pro
              </span>
            )}
          </h2>
          <p className="text-slate-600">
            Customers message your store's WhatsApp number: Snowie shows products with photos, builds their cart, sends a
            checkout link, and answers "where is my order?".
          </p>
        </div>
      </div>

      {!state.in_plan && <p className="text-slate-600">This is part of the Pro plan.</p>}
      {state.in_plan && !state.can_edit && !state.connected && (
        <p className="text-slate-600">The store owner can connect the store's WhatsApp number here.</p>
      )}

      {state.in_plan && state.can_edit && !state.connected && (
        <div className="space-y-3">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-inset ring-amber-200">
            Use a number only for your store: everyone who messages it gets Snowie's shopping assistant.
          </p>
          <button type="button" disabled={!edit} onClick={() => void send({ connect: true })} className={btn.primary}>
            {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <QrCode aria-hidden className="h-4 w-4" />}
            Connect WhatsApp
          </button>
        </div>
      )}

      {state.connected && (
        <div className="space-y-3">
          {link && (
            <p className={`flex items-start gap-2 ${link.ok ? "text-emerald-800" : "text-amber-900"}`}>
              {link.ok ? <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>
                {link.text}
                {state.number ? ` Number: +${state.number}.` : ""}
              </span>
            </p>
          )}

          {!state.status?.logged_in && !state.status?.error && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-center ring-1 ring-inset ring-slate-200">
              <p className="font-medium text-slate-900">Scan this with the number you want customers to message</p>
              <p className="text-slate-600">WhatsApp → Settings → Linked devices → Link a device</p>
              {qrImage ? (
                <img src={qrImage} alt="WhatsApp QR code" className="mx-auto h-48 w-48 rounded-lg ring-1 ring-slate-200" />
              ) : (
                <span className="flex items-center justify-center gap-2 py-8 text-slate-500">
                  <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Getting a QR code…
                </span>
              )}
              <p className="text-xs text-slate-500">This updates on its own once scanned.</p>
            </div>
          )}

          {state.status?.logged_in && (
            <p className="text-slate-700">
              {state.receiving
                ? `Receiving customer messages${state.last_message_at ? `, last at ${new Date(state.last_message_at).toLocaleString()}` : ""}.`
                : "Ready. Send a message to your store's number to test it."}
            </p>
          )}

          {state.status?.logged_in && state.can_edit && (
            <label className="flex items-center justify-between gap-4">
              <span className="font-medium text-slate-900">Answer customers</span>
              <input
                type="checkbox"
                role="switch"
                className="h-4 w-4 accent-brand-700"
                checked={Boolean(state.enabled)}
                disabled={!edit}
                onChange={(e) => void send({ enabled: e.target.checked })}
              />
            </label>
          )}

          {state.can_edit && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="button" disabled={busy} onClick={() => void send({ check: true })} className={btn.secondary}>
                <RefreshCw aria-hidden className="h-4 w-4" /> Check status
              </button>
              {confirmRemove ? (
                <>
                  <span className="text-slate-700">Disconnect this number?</span>
                  <button type="button" disabled={busy} onClick={() => void send({ disconnect: true })} className={btn.secondary}>
                    Yes, disconnect
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(false)} className={btn.ghost}>
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)} className={btn.ghost}>
                  Disconnect
                </button>
              )}
            </div>
          )}

          {state.can_edit && state.status?.error && (
            <button type="button" disabled={busy} onClick={() => void send({ connect: true })} className={btn.primary}>
              {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
              Reconnect
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
    </section>
  );
}
