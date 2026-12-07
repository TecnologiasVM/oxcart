"use client";

/*
 * The marks under an answer, in a build that offers them (lib/feedback.ts): thumbs up, thumbs down, and beside
 * them, before any click, one line that says what sending stores.
 *
 * Thumbs up sends at once. Thumbs down sends nothing: it opens the reasons to tick and a note of at most 500
 * characters, and "Send" sends. A mark already sent shows on its button, and a new one replaces it. A send that
 * fails says so plainly, and says that nothing was stored. Nothing a visitor wrote is shown back from the store:
 * the form shows what this browser kept with the turn.
 */
import { useEffect, useId, useRef, useState } from "react";
import { NOTE_MAX, REASONS, newKey, sendFeedback } from "@/lib/feedback";
import type { Mark, Reason, Sent, TurnFeedback } from "@/lib/feedback";
import type { Turn } from "@/lib/conversation";
import type { Labels } from "@/lib/i18n";

type Props = { turn: Turn; t: Labels; onFeedback: (turnId: string, feedback: TurnFeedback) => void };

// a drawing beside the button's words, with no name of its own: the button is named by its text
const Thumb = ({ down }: { down?: boolean }) => (
  <svg className="fb__icon" width="18" height="18" viewBox="0 0 24 24" role="presentation" focusable="false" style={down ? { transform: "rotate(180deg)" } : undefined}>
    <path d="M2 10h4v11H2zM8 21h9.2a2 2 0 0 0 1.9-1.4l2.7-7.6a2 2 0 0 0-1.9-2.7H14l.9-4.1A2.2 2.2 0 0 0 12.8 2.5L8 9.5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export default function Feedback({ turn, t, onFeedback }: Props) {
  const sent = turn.feedback;
  const key = useRef(sent?.key ?? ""); // one key for this answer, the same on a second try and on a changed mark
  const [form, setForm] = useState(false);
  const [reasons, setReasons] = useState<Reason[]>(sent?.mark === "down" ? sent.reasons : []);
  const [note, setNote] = useState(sent?.mark === "down" ? sent.note : "");
  const [state, setState] = useState<"idle" | "sending" | Sent>("idle");
  const downButton = useRef<HTMLButtonElement | null>(null);
  const back = useRef(false); // the form has just closed: focus goes back to the button that opened it
  const base = useId();
  const sayId = `${base}-say`;
  const sending = state === "sending";

  const send = async (mark: Mark) => {
    if (sending) return;
    if (!key.current) key.current = newKey();
    const feedback: TurnFeedback = { key: key.current, mark, reasons: mark === "down" ? reasons : [], note: mark === "down" ? note.slice(0, NOTE_MAX) : "" };
    setState("sending");
    const result = await sendFeedback(turn, feedback);
    setState(result);
    if (result !== "ok") return;
    onFeedback(turn.id, feedback);
    if (mark === "up") {
      setReasons([]);
      setNote("");
    }
    if (form) {
      back.current = true;
      setForm(false);
    }
  };
  // once the form is gone and the buttons can take focus again (they cannot while a mark is being sent)
  useEffect(() => {
    if (form || sending || !back.current) return;
    back.current = false;
    downButton.current?.focus();
  }, [form, sending]);
  const tick = (reason: Reason, on: boolean) => setReasons((now) => REASONS.filter((r) => (r === reason ? on : now.includes(r))));
  const close = () => {
    back.current = true;
    setForm(false);
  };

  return (
    <div className="fb" role="group" aria-label={t.fbTitle} data-testid="feedback">
      <div className="fb__row">
        <span className="fb__marks">
          <button type="button" className="fb__btn" aria-pressed={sent?.mark === "up"} aria-describedby={sayId} disabled={sending} onClick={() => send("up")} data-testid="feedback-up">
            <Thumb /><span>{t.fbUp}</span>
          </button>
          <button
            type="button" className="fb__btn" ref={downButton} aria-pressed={sent?.mark === "down"} aria-expanded={form} aria-describedby={sayId} disabled={sending}
            onClick={() => (form ? close() : setForm(true))} data-testid="feedback-down"
          >
            <Thumb down /><span>{t.fbDown}</span>
          </button>
        </span>
        <p className="fb__say" id={sayId} data-testid="feedback-say">{t.fbSay}</p>
      </div>
      {form && (
        <form className="fb__form" onSubmit={(e) => { e.preventDefault(); void send("down"); }} data-testid="feedback-form">
          <fieldset className="fb__reasons">
            <legend>{t.fbReasonsTitle}</legend>
            {REASONS.map((reason) => (
              <label key={reason} className="fb__reason">
                <input type="checkbox" checked={reasons.includes(reason)} onChange={(e) => tick(reason, e.target.checked)} data-testid={`feedback-reason-${reason}`} />
                <span>{t.fbReasons[reason]}</span>
              </label>
            ))}
          </fieldset>
          <label className="fb__notelabel" htmlFor={`${base}-note`}>{t.fbNote}</label>
          <textarea id={`${base}-note`} className="fb__note" rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))} aria-describedby={`${base}-left`} data-testid="feedback-note" />
          <p className="fb__left" id={`${base}-left`} data-testid="feedback-left">{t.fbLeft(NOTE_MAX - note.length)}</p>
          <p className="fb__go">
            <button type="submit" className="ask-btn" disabled={sending} data-testid="feedback-send">{t.fbSend}</button>
            <button type="button" className="textlink" onClick={close} data-testid="feedback-cancel">{t.fbCancel}</button>
          </p>
        </form>
      )}
      <p className={`fb__state${state === "failed" || state === "full" ? " fb__state--bad" : ""}`} role={state === "failed" || state === "full" ? "alert" : "status"} data-testid="feedback-state">
        {state === "sending" ? t.fbSending : state === "ok" ? t.fbSent : state === "failed" ? t.fbFailed : state === "full" ? t.fbFull : ""}
      </p>
    </div>
  );
}
