"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { connectionStatus, skillFields, type OfficeSkill } from "./skill-learning";
import {
  demoProduct,
  demoRules,
  makeProductDraft,
  type ProductDraft,
  type WorkProfile,
} from "./work-profile";

type SettingsProps = {
  // 哪一隻企鵝（strawberry／glasses／matcha）：記憶分「自己的」和「共用」
  station: string;
  name: string;
  profile: WorkProfile;
  onSave: (profile: WorkProfile) => boolean;
  onEditSkill: (skill: OfficeSkill) => void;
};

type Memory = { id: string; scope: string; text: string };

/** 企鵝的記憶：這隻自己的＋三隻共用的，可以改、可以刪（刪除要確認）。 */
function MemorySection({ station, name }: { station: string; name: string }) {
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [armed, setArmed] = useState("");

  // 重新讀取：改成加 1，讓下面的 effect 再抓一次
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/ai-office/memories", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as { ok?: boolean; memories?: Memory[]; error?: string } | null;
        if (!response.ok || !result?.ok) throw new Error(result?.error || "記憶讀不到。");
        if (alive) { setMemories(result.memories ?? []); setError(""); }
      })
      .catch((failure) => { if (alive) setError(failure instanceof Error ? failure.message : "記憶讀不到。"); });
    return () => { alive = false; };
  }, [tick]);

  async function call(body: Record<string, unknown>) {
    const response = await fetch("/api/ai-office/memories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
    if (!response.ok || !result?.ok) { setError(result?.error || "沒有成功，請再試一次。"); return false; }
    setTick((value) => value + 1);
    return true;
  }

  const groups: [string, string][] = [[station, `${name}自己的`], ["shared", "三隻共用的"]];
  return (
    <fieldset>
      <legend>記憶（教過的事）</legend>
      <p className="office-work-hint">你在聊天裡教的規則和偏好，企鵝每次對話都會照著做。在這裡可以改或刪；也可以在聊天裡說「忘掉 OO」。</p>
      {error && <p role="alert">{error}</p>}
      {memories === null && !error && <p className="office-work-hint">讀取中…</p>}
      {memories && groups.map(([scope, label]) => {
        const list = memories.filter((item) => item.scope === scope);
        return (
          <div key={scope} className="office-memory-group">
            <strong>{label}（{list.length}）</strong>
            {!list.length && <p className="office-work-hint">還沒有。</p>}
            {list.map((item) => (
              <div className="office-work-job" key={item.id}>
                {editing?.id === item.id ? <>
                  <input aria-label="記憶內容" maxLength={500} value={editing.text} onChange={(event) => setEditing({ id: item.id, text: event.target.value })} />
                  <button type="button" onClick={() => void call({ action: "update", id: item.id, text: editing.text }).then((ok) => { if (ok) setEditing(null); })}>儲存</button>
                  <button type="button" onClick={() => setEditing(null)}>取消</button>
                </> : <>
                  <span className="office-memory-text">{item.text}</span>
                  <button type="button" onClick={() => setEditing({ id: item.id, text: item.text })}>修改</button>
                  {armed === item.id
                    ? <button type="button" className="office-trash" onClick={() => void call({ action: "delete", id: item.id }).then(() => setArmed(""))}>確定刪除</button>
                    : <button type="button" className="office-trash" aria-label="刪除這則記憶" onClick={() => setArmed(item.id)}>刪除</button>}
                </>}
              </div>
            ))}
          </div>
        );
      })}
    </fieldset>
  );
}

export function WorkSettings({ station, name, profile, onSave, onEditSkill }: SettingsProps) {
  const [shown, setShown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [buffer, setBuffer] = useState(profile);
  const [error, setError] = useState("");

  function open() {
    setBuffer({ ...profile, name: profile.name || name });
    setError("");
    setShown(true);
    dialog.current?.showModal();
  }

  function addDemo() {
    setBuffer((current) => ({
      ...current,
      rules: [...new Set([...current.rules.split("\n").filter(Boolean), ...demoRules])].join("\n"),
      examples: current.examples.some((item) => item.source === demoProduct.source)
        ? current.examples
        : [...current.examples, { source: demoProduct.source, title: demoProduct.title, description: demoProduct.description }],
    }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const examples = buffer.examples.map(({ source, title, description }) => ({
      source: source.trim(), title: title.trim(), description: description.trim(),
    }));
    const hasIncomplete = examples.some((item) => (item.source || item.title || item.description) && (!item.source || !item.title));
    if (hasIncomplete) {
      setError("每筆範例至少需要來源資料和預期商品名稱。");
      return;
    }
    const saved = onSave({
      ...profile,
      name: buffer.name.trim(),
      rules: buffer.rules.trim(),
      examples: examples.filter((item) => item.source),
      jobs: [...new Set(buffer.jobs.map((job) => job.trim()).filter(Boolean))],
    });
    if (saved) dialog.current?.close();
    else setError("瀏覽器無法儲存設定。");
  }

  return (
    <>
      <button type="button" onClick={open}>工作設定</button>
      <dialog ref={dialog} className="office-todo-dialog office-work-dialog" aria-labelledby={titleId} onClose={() => setShown(false)}>
        <header>
          <h2 id={titleId}>{name} · 工作設定</h2>
          <button type="button" aria-label="關閉工作設定" onClick={() => dialog.current?.close()}>✕</button>
        </header>
        <form onSubmit={save}>
          <label>名稱<input value={buffer.name} maxLength={20} placeholder={name}
            onChange={(event) => setBuffer({ ...buffer, name: event.target.value })} /></label>
          <label>工作規則
            <textarea rows={4} maxLength={4000} value={buffer.rules} onChange={(event) => setBuffer({ ...buffer, rules: event.target.value })} />
          </label>
          <p className="office-work-hint">目前可執行的格式為「商品名稱前綴：…」與「描述補充：…」。其他規則會保存供模型接入後使用。</p>
          <fieldset>
            <legend>範例</legend>
            {buffer.examples.map((item, index) => (
              <div className="office-work-card" key={index}>
                <label>範例來源 {index + 1}<textarea rows={2} maxLength={4000} value={item.source}
                  onChange={(event) => setBuffer({ ...buffer, examples: buffer.examples.map((entry, i) => i === index ? { ...entry, source: event.target.value } : entry) })} /></label>
                <label>預期商品名稱 {index + 1}<input maxLength={150} value={item.title}
                  onChange={(event) => setBuffer({ ...buffer, examples: buffer.examples.map((entry, i) => i === index ? { ...entry, title: event.target.value } : entry) })} /></label>
                <label>預期商品描述 {index + 1}<textarea rows={2} maxLength={4000} value={item.description}
                  onChange={(event) => setBuffer({ ...buffer, examples: buffer.examples.map((entry, i) => i === index ? { ...entry, description: event.target.value } : entry) })} /></label>
                <button type="button" onClick={() => setBuffer({ ...buffer, examples: buffer.examples.filter((_, i) => i !== index) })}>移除範例 {index + 1}</button>
              </div>
            ))}
            <div className="office-work-buttons">
              <button type="button" onClick={() => setBuffer({ ...buffer, examples: [...buffer.examples, { source: "", title: "", description: "" }] })}>新增範例</button>
              <button type="button" onClick={addDemo}>加入舊商品示範規則與範例</button>
            </div>
          </fieldset>
          <fieldset>
            <legend>常用工作</legend>
            {buffer.jobs.map((job, index) => (
              <div className="office-work-job" key={index}>
                <input aria-label={`常用工作 ${index + 1}`} maxLength={60} value={job}
                  onChange={(event) => setBuffer({ ...buffer, jobs: buffer.jobs.map((entry, i) => i === index ? event.target.value : entry) })} />
                <button type="button" aria-label={`移除常用工作 ${index + 1}`}
                  onClick={() => setBuffer({ ...buffer, jobs: buffer.jobs.filter((_, i) => i !== index) })}>移除</button>
              </div>
            ))}
            <button type="button" onClick={() => setBuffer({ ...buffer, jobs: [...buffer.jobs, ""] })}>新增常用工作</button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <button type="submit">儲存工作設定</button>
        </form>
        {shown && <MemorySection station={station} name={name} />}
        <fieldset>
          <legend>已儲存技能</legend>
          {profile.skills.length === 0 && <p className="office-work-hint">可以在聊天室教企鵝新技能。</p>}
          {profile.skills.map((skill) => (
            <details key={skill.id} className="office-work-card">
              <summary>{skill.name}</summary>
              {skillFields.map(({ key, label }) => (
                <div key={key}><strong>{label}</strong><p className="office-preserve-lines">{skill[key]}</p></div>
              ))}
              <p className="office-preserve-lines">{connectionStatus(skill).join("\n")}</p>
              <button type="button" onClick={() => {
                dialog.current?.close();
                onEditSkill(skill);
              }}>在聊天室修改「{skill.name}」</button>
            </details>
          ))}
        </fieldset>
      </dialog>
    </>
  );
}

export function ProductDraftTool({ profile }: { profile: WorkProfile }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState("");
  const [price, setPrice] = useState("");
  const [draft, setDraft] = useState<ProductDraft>();
  const [notice, setNotice] = useState("");

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!source.trim()) {
      setNotice("請先貼上日本商品資料。");
      return;
    }
    const result = makeProductDraft(source, price, profile);
    if (!result) {
      setNotice("台幣售價請填整數，或留空標為待定。");
      return;
    }
    setDraft(result.draft);
    setNotice(`已產生可編輯草稿${result.usedExample ? "，已套用相符範例" : ""}${result.usedRules ? "，已套用可執行規則" : ""}。`);
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>商品草稿</button>
      <dialog ref={dialog} className="office-todo-dialog office-work-dialog" aria-labelledby="office-draft-title">
        <header>
          <h2 id="office-draft-title">商品草稿</h2>
          <button type="button" aria-label="關閉商品草稿" onClick={() => dialog.current?.close()}>✕</button>
        </header>
        <p className="office-work-hint">目前使用本機欄位整理。請貼上有標籤的商品資料，售價以你填入的台幣為準。草稿留待你確認後發布。</p>
        <div className="office-work-buttons">
          <button type="button" onClick={() => {
            setSource(demoProduct.source);
            setPrice(demoProduct.price);
            setNotice("");
          }}>帶入寶可夢盲盒示範</button>
          <a href={demoProduct.url} target="_blank" rel="noreferrer">已上架商品</a>
        </div>
        <form onSubmit={generate}>
          <label>日本商品資料
            <textarea required rows={4} maxLength={12000} value={source} placeholder="商品名：…&#10;種類：…&#10;商品説明：…"
              onChange={(event) => setSource(event.target.value)} />
          </label>
          <label>台幣售價<input inputMode="numeric" value={price} maxLength={24} placeholder="留空則為待定" onChange={(event) => setPrice(event.target.value)} /></label>
          <button type="submit">產生草稿</button>
        </form>
        {notice && <p role="status">{notice}</p>}
        {draft && (
          <fieldset className="office-work-result">
            <legend>草稿內容</legend>
            {([["title", "商品名稱"], ["originalName", "原文名稱"], ["price", "草稿售價 (NT$)"], ["variants", "款式"]] as const).map(([key, label]) => (
              <label key={key}>{label}<input value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} /></label>
            ))}
            <label>商品描述<textarea rows={4} value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          </fieldset>
        )}
      </dialog>
    </>
  );
}
