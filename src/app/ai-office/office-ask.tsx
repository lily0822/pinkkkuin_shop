"use client";

import { useEffect, useRef } from "react";
import { useAsk } from "./office-work";

// 「要停掉嗎？」「手上還有工作，要怎麼做？」這類選擇視窗。整個辦公室只有一個，
// 由 office-work.ts 的 askChoice 打開；開在其他視窗（例如糯糯的商品表）上面也看得到。

export default function OfficeAsk() {
  const ask = useAsk();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const box = dialog.current;
    if (ask && box && !box.open) box.showModal();
    if (!ask && box?.open) box.close();
  }, [ask]);

  if (!ask) return <dialog ref={dialog} className="office-ask" hidden />;
  return (
    <dialog ref={dialog} className="office-ask" aria-labelledby={`office-ask-${ask.id}`} aria-describedby={`office-ask-text-${ask.id}`}
      onClose={() => ask.resolve(null)}>
      <h2 id={`office-ask-${ask.id}`}>{ask.title}</h2>
      <p id={`office-ask-text-${ask.id}`} className="office-preserve-lines">{ask.message}</p>
      <div className="office-ask-actions">
        {ask.options.map((option) => (
          <button key={option.value} type="button" className={`office-ask-button is-${option.tone ?? "quiet"}`}
            onClick={() => ask.resolve(option.value)}>{option.label}</button>
        ))}
      </div>
    </dialog>
  );
}
