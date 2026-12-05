"use client";

/*
 * The first screen: what the page does, the question box (the privacy link inside it, at the left:
 * read, and reached by keyboard, before a question can be sent), the questions to try, and the way
 * to how it works and how it was evaluated.
 *
 * Beside them a plate of stamps cropped from the literature, read at run time from the figures host
 * (lib/figures.ts); on a phone the plate comes first, as one band of eight. Without that list nothing
 * is drawn and no room is kept.
 */
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Example, StoredExample } from "@/lib/ask";
import type { PlateItem } from "@/lib/figures";
import { figureFailed, figureSrc, plateList, plateShown, useFigureFailures } from "@/lib/figures";
import type { Labels } from "@/lib/i18n";
import { HOW_URL } from "./parts";

type Props = {
  t: Labels;
  box: ReactNode; // the question box, and under it the privacy text when it is open
  busy: boolean;
  examples: Example[];
  stored: StoredExample[];
  pick: (example: Example) => void;
};

export default function FirstScreen({ t, box, busy, examples, stored, pick }: Props) {
  const [plate, setPlate] = useState<PlateItem[]>([]);
  useEffect(() => {
    let live = true;
    plateList().then((items) => live && setPlate(items));
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <div className="first__part first__head">
        <h1>{t.title}</h1>
        <p className="first__what">{t.what}</p>
        <div className="ask-first">{box}</div>
      </div>
      {/* the human check's element stands between these two parts (Chat.tsx) */}
      <div className="first__part first__more">
        {examples.length > 0 && (
          <section className="examples" aria-labelledby="examples-h">
            <h2 id="examples-h" className="label">{t.examples}</h2>
            {stored.length > 0 && <p className="examples__note">{t.storedAll}</p>}
            <ul>
              {examples.map((example) => (
                <li key={example.question}>
                  <button type="button" className="example" lang={example.lang} onClick={() => pick(example)} disabled={busy}>
                    <span>{example.question}</span><span className="example__go" aria-hidden="true">→</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="first__how"><a href={HOW_URL}>{t.evalLink}</a></p>
      </div>
      {plate.length > 0 && <Plate items={plate} caption={t.plateCaption} />}
    </>
  );
}

/**
 * The plate: a ruled grid, each crop at its own proportions in a square cell, never larger than its
 * pixels. Decoration beside the title: the pictures have empty alt text and the caption says what
 * they are. The cells are square, so their room is held before any file arrives.
 */
function Plate({ items: all, caption }: { items: PlateItem[]; caption: string }) {
  useFigureFailures(); // a picture whose file fails leaves the plate, and the plate goes when none is left
  const items = plateShown(all);
  if (items.length === 0) return null;
  return (
    <figure className="first__part plate" data-testid="plate">
      <ul className="plate__grid" aria-hidden="true">
        {items.map((item, i) => {
          const src = figureSrc(item.digest);
          return src ? (
            <li key={`${i}-${item.digest}`}>
              <img src={src} width={item.width} height={item.height} style={{ maxWidth: item.width, maxHeight: item.height }} loading="lazy" decoding="async" alt="" onError={() => figureFailed(item.digest)} />
            </li>
          ) : null;
        })}
      </ul>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
