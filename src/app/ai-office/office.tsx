"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import TodoBoard from "./todo-board";
import SkillChat from "./skill-chat";
import { isOfficeSkill } from "./skill-learning";
import { emptyProfile, type WorkProfile } from "./work-profile";
import { taskLabels, type OfficeTask, type OfficeTaskRequest } from "./office-tasks";
import { OfficeEnvironmentContext, type OfficeEnvironment } from "./office-environment";
import OfficeAsk from "./office-ask";
import OfficeWorkFrames from "./office-work-frames";
import { fetchHealth } from "./office-jobs-client";
import { requestStop, useWork } from "./office-work";

const profileKey = "pinkkkuin_ai_office_work_profiles_v1";

const workstations = [
  {
    id: "strawberry",
    name: "莓莓",
    description: "粉色貝雷帽＋草莓包企鵝",
    icon: "🍓",
    label: { left: "25.8%", top: "38.7%" },
    bubble: { left: "16.2%", top: "32.9%" },
    badge: { left: "33%", top: "33.5%" },
    position: { left: "21.05%", top: "41.35%", width: "10.3%", height: "19.9%" },
    eyes: [[20.5, 47], [48.4, 47.5]],
  },
  {
    id: "glasses",
    name: "糯糯",
    description: "圓眼鏡＋紫圍巾幼企鵝",
    icon: "👓",
    label: { left: "52.3%", top: "22.6%" },
    bubble: { left: "42.3%", top: "16.9%" },
    badge: { left: "59%", top: "17.2%" },
    position: { left: "48.05%", top: "25.35%", width: "8.57%", height: "14.2%" },
    eyes: [[17.9, 39.2], [50.7, 42.7]],
  },
  {
    id: "matcha",
    name: "箱箱",
    description: "抹茶圍裙＋小紙箱企鵝",
    icon: "📦",
    label: { left: "60.1%", top: "51.1%" },
    bubble: { left: "50.6%", top: "45.4%" },
    badge: { left: "67.4%", top: "45.8%" },
    position: { left: "55.6%", top: "53.88%", width: "9.47%", height: "17.3%" },
    eyes: [[14.9, 35.1], [48.6, 35.6]],
  },
];

type Workstation = (typeof workstations)[number];
type WorkstationProps = {
  workstation: Workstation;
  selected: boolean;
  onSelect: () => void;
};

function WorkstationName({ workstation, selected, onSelect }: WorkstationProps) {
  return (
    <button
      type="button"
      className={`ai-office-workstation-name${selected ? " is-active" : ""}`}
      style={workstation.label}
      aria-label={`${workstation.name}：${workstation.description}`}
      aria-pressed={selected}
      aria-controls="ai-office-chat"
      onClick={onSelect}
    >
      {workstation.name}
    </button>
  );
}

function Penguin({ workstation, selected, onSelect }: WorkstationProps) {
  return (
    <button
      type="button"
      className={`ai-office-penguin ai-office-penguin--${workstation.id}${selected ? " is-active" : ""}`}
      style={workstation.position}
      aria-label={`選擇${workstation.name}，${workstation.description}`}
      aria-pressed={selected}
      aria-controls="ai-office-chat"
      tabIndex={-1}
      onClick={onSelect}
    >
      {workstation.id === "strawberry" && workstation.eyes.map(([left, top]) => (
        <span key={left} className="ai-office-penguin-eye" aria-hidden="true" style={{ left: `${left}%`, top: `${top}%` }} />
      ))}
    </button>
  );
}

function SceneActivity({ workstation, greeting, task, onOpen }: {
  workstation: Workstation; greeting?: number; task?: OfficeTask; onOpen: (task: OfficeTask) => void;
}) {
  const progress = task?.state === "working" && task.total != null && task.total > 0 ? `${task.done ?? 0}／${task.total}` : undefined;
  const work = useWork(workstation.id);
  const queued = work.queue.length;
  return <>
    <div className={`ai-office-head-frame ai-office-head-frame--${workstation.id}`} aria-hidden="true">
      {greeting ? <span className="ai-office-head-art is-greeting" key={greeting} /> : <span className="ai-office-head-art" />}
    </div>
    {greeting && <span key={greeting} style={workstation.bubble} className="ai-office-speech-bubble" role="status" aria-label={`${workstation.name}收到你的招呼`}>
      <i /><i /><i />
    </span>}
    {(task || work.busy || queued > 0) && <div className="ai-office-badge-group" style={workstation.badge}>
    {task && <button type="button" className={`ai-office-task-badge ai-office-task-badge--${task.state}`}
      aria-label={`${workstation.name}：${taskLabels[task.state]}${progress ? ` ${progress}` : ""}，${task.title}`}
      title={task.detail} onClick={() => onOpen(task)}>
      {task.state === "working" ? <i className={task.phase === "images" ? "ai-office-photo-symbol" : "ai-office-gear-symbol"} aria-hidden="true" />
        : <span aria-hidden="true">{task.state === "review" ? "✓" : task.state === "waiting" ? "?" : "!"}</span>}
      {progress && <small aria-hidden="true">{progress}</small>}
    </button>}
    {/* 排隊等著做的工作數 */}
    {queued > 0 && <span className="ai-office-queue-count" role="status" aria-label={`${workstation.name}還有 ${queued} 件工作排隊`}>排隊 {queued}</span>}
    {/* 停止鍵：手上這一件做完才停 */}
    {work.busy && <button type="button" className="ai-office-stop-badge" disabled={work.stopping}
      aria-label={work.stopping ? `${workstation.name}做完這一件就停` : `停止${workstation.name}的工作：${work.summary}`}
      title={work.stopping ? "做完這一件就停…" : `停止：${work.summary}（做完手上這一件才停）`}
      onClick={() => requestStop(workstation.id)}>
      <i aria-hidden="true" />{work.stopping ? "停止中" : "停"}
    </button>}
    </div>}
  </>;
}

function ConversationPanel({
  workstation,
  stations,
  profiles,
  onSaveProfile,
  onClose,
  onTaskChange,
  taskRequest,
}: {
  workstation: Workstation | undefined;
  stations: Workstation[];
  profiles: Record<string, WorkProfile>;
  onSaveProfile: (id: string, profile: WorkProfile) => boolean;
  onClose: () => void;
  onTaskChange: (workstation: string, task?: OfficeTask) => void;
  taskRequest?: OfficeTaskRequest;
}) {
  return (
    <aside className="ai-office-chat" id="ai-office-chat" aria-label="對話面板">
      <header className="ai-office-chat-header">
        <span className="ai-office-chat-avatar" aria-hidden="true">{workstation?.icon ?? "🌸"}</span>
        <div className="ai-office-chat-heading" aria-live="polite">
          <strong>{workstation?.name ?? "對話面板"}</strong>
          {workstation && <small>{workstation.description}</small>}
        </div>
        <button type="button" className="ai-office-mobile-close" aria-label="收起對話面板" onClick={onClose}>
          <span aria-hidden="true">⌃</span>
        </button>
      </header>
      {stations.map((station) => <div key={station.id} className="ai-office-chat-station" hidden={workstation?.id !== station.id}>
        <SkillChat id={station.id} name={station.name} profile={profiles[station.id] ?? emptyProfile}
          onSave={(profile) => onSaveProfile(station.id, profile)} onTaskChange={onTaskChange} taskRequest={taskRequest} />
      </div>)}
      {!workstation && (
        <div className="ai-office-chat-body">
          <div className="ai-office-empty">
            <span className="ai-office-empty-icon" aria-hidden="true">🌸</span>
            <strong>點選企鵝或工位名稱</strong>
          </div>
        </div>
      )}
    </aside>
  );
}

export default function Office({ environment }: { environment: OfficeEnvironment }) {
  const [selectedId, setSelectedId] = useState<string>();
  const [chatOpen, setChatOpen] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  // 打開辦公室就自我檢查一次：伺服器叫不到自己，工作會卡住，不要等卡住才發現
  useEffect(() => {
    let alive = true;
    void fetchHealth().then((list) => { if (alive) setProblems(list); });
    return () => { alive = false; };
  }, []);
  const [profiles, setProfiles] = useState<Record<string, WorkProfile>>({});
  const [tasks, setTasks] = useState<Record<string, OfficeTask | undefined>>({});
  const [greetings, setGreetings] = useState<Record<string, number | undefined>>({});
  const [taskRequest, setTaskRequest] = useState<OfficeTaskRequest>();
  const timers = useRef<Record<string, number>>({});
  const sequence = useRef(0);
  const sceneRef = useRef<HTMLDivElement>(null);
  const namedWorkstations = workstations.map((workstation) => ({
    ...workstation,
    name: profiles[workstation.id]?.name || workstation.name,
  }));
  const selected = namedWorkstations.find((workstation) => workstation.id === selectedId);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(profileKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setProfiles(Object.fromEntries(workstations.flatMap(({ id }) => {
            const profile = parsed[id];
            return profile && typeof profile.name === "string" && typeof profile.rules === "string"
              && Array.isArray(profile.examples) && profile.examples.every((item: unknown) =>
                item && typeof item === "object" && "source" in item && typeof item.source === "string"
                && "title" in item && typeof item.title === "string"
                && "description" in item && typeof item.description === "string")
              && Array.isArray(profile.jobs) && profile.jobs.every((job: unknown) => typeof job === "string")
              ? [[id, { ...profile, skills: Array.isArray(profile.skills) ? profile.skills.filter(isOfficeSkill) : [] }]]
              : [];
          })));
        }
      }
    } catch {
      // New profiles can still be created if saved data is unreadable.
    }
  }, []);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => Object.values(activeTimers).forEach((timer) => window.clearTimeout(timer));
  }, []);

  const updateIndicator = useCallback((id: string, task?: OfficeTask) => {
    setTasks((current) => current[id] === task ? current : { ...current, [id]: task });
  }, []);

  function saveProfile(id: string, profile: WorkProfile) {
    const next = { ...profiles, [id]: profile };
    try {
      localStorage.setItem(profileKey, JSON.stringify(next));
    } catch {
      return false;
    }
    setProfiles(next);
    return true;
  }

  useEffect(() => {
    if (chatOpen && window.matchMedia("(max-width: 720px)").matches) {
      document.getElementById("ai-office-chat")?.scrollIntoView({ block: "start" });
    }
  }, [chatOpen, selectedId]);

  function selectWorkstation(id: string) {
    setSelectedId(id);
    setChatOpen(true);
    const animation = ++sequence.current;
    setGreetings((current) => ({ ...current, [id]: animation }));
    window.clearTimeout(timers.current[id]);
    timers.current[id] = window.setTimeout(() => {
      setGreetings((current) => ({ ...current, [id]: undefined }));
      delete timers.current[id];
    }, 2300);
  }

  /** 工作框點一件事：打開那隻企鵝的面板和那件事的視窗。 */
  function openWork(workstation: string, id: string) {
    setSelectedId(workstation);
    setChatOpen(true);
    setTaskRequest({ workstation, id, sequence: ++sequence.current });
  }

  function openTask(workstation: string, task: OfficeTask) {
    setSelectedId(workstation);
    setChatOpen(true);
    setTaskRequest({ workstation, id: task.id, sequence: ++sequence.current });
  }

  function closeChat() {
    setChatOpen(false);
    sceneRef.current?.querySelector<HTMLButtonElement>(".ai-office-workstation-name.is-active")
      ?.focus({ preventScroll: true });
    sceneRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <OfficeEnvironmentContext.Provider value={environment}>
    <main className="ai-office-page">
      {/* 連 Staging 一定要看得到 STAGING（比照主站）；連正式站不顯示 */}
      {environment === "staging" && <div className="office-staging-badge" role="note" aria-label="目前連線測試站（Staging）">STAGING</div>}
      {problems.length > 0 && (
        <div className="office-health-alert" role="alert">
          {problems.map((text) => <p key={text}>{text}</p>)}
        </div>
      )}
      <header><h1>Pinkkkuin AI 辦公室</h1></header>
      <div className={`ai-office-shell${chatOpen ? " mobile-chat-open" : ""}`}>
        <div className="ai-office-main">
        <div className="ai-office-scene" ref={sceneRef}>
          <Image
            className="ai-office-scene-image"
            src="/ai-office/office-seated-preview.png"
            alt="三隻企鵝坐在木桌前，粉色沙發上方掛著待辦白板"
            width={1563}
            height={1006}
            unoptimized
          />
          {namedWorkstations.map((workstation) => {
            const props = {
              workstation,
              selected: workstation.id === selectedId,
              onSelect: () => selectWorkstation(workstation.id),
            };
            return (
              <div key={workstation.id}>
                <Penguin {...props} />
                <WorkstationName {...props} />
                <SceneActivity workstation={workstation} greeting={greetings[workstation.id]} task={tasks[workstation.id]}
                  onOpen={(task) => openTask(workstation.id, task)} />
              </div>
            );
          })}
          <TodoBoard />
        </div>
        <OfficeWorkFrames onOpen={openWork} names={{
          strawberry: namedWorkstations[0].name, glasses: namedWorkstations[1].name, matcha: namedWorkstations[2].name,
        }} />
        </div>
        <OfficeAsk />
        <ConversationPanel workstation={selected} stations={namedWorkstations} profiles={profiles}
          onSaveProfile={saveProfile} onClose={closeChat} onTaskChange={updateIndicator} taskRequest={taskRequest} />
      </div>
    </main>
    </OfficeEnvironmentContext.Provider>
  );
}
