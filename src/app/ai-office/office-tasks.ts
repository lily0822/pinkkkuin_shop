export type OfficeTaskState = "working" | "waiting" | "review" | "issue";

export type OfficeTask = {
  id: string;
  state: OfficeTaskState;
  title: string;
  detail: string;
  sources: string[];
  done?: number;
  total?: number;
  kind: "import" | "question";
  phase?: "images";
  issues?: { source: string; reason: string }[];
  acknowledged?: boolean;
};

export type OfficeTaskRequest = { workstation: string; id: string; sequence: number };

export const taskLabels: Record<OfficeTaskState, string> = {
  working: "處理中",
  waiting: "等你補資料",
  review: "待核對",
  issue: "需要處理",
};

export function resumeOfficeTask(task: OfficeTask): OfficeTask {
  return task.state === "working" ? { ...task, state: "issue", detail: "上次工作在重新整理時中斷，請查看已保留的資料或重試。" } : task;
}
