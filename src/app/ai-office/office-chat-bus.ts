// 把聊天框以外發生的事（糯糯的設定卡、上架結果、莓莓交來的批次單）
// 放進某隻企鵝的聊天紀錄，跟使用者打的字排在同一條時間線上。
// 聊天框（skill-chat.tsx）收到後照收到的時間接在最下面，並一起存進 sessionStorage，
// 重新整理後順序不變。聊天框還沒準備好時先排隊，準備好再補進去。

export type ChatPost = {
  text: string;
  // wizard：糯糯的上架設定卡（最新的一張是可以操作的卡片，舊的只留文字）
  // fill：箱箱的集運單訊息（後面帶「打開確認表」按鈕）
  kind?: "wizard" | "fill";
  batchId?: string;
  // 莓莓：附一張「開始採集」確認卡（分類頁超過一批上限時，問要不要再開一批）
  collectUrls?: string[];
};

type Listener = (posts: ChatPost[]) => void;

const listeners = new Map<string, Set<Listener>>();
const queued = new Map<string, ChatPost[]>();

export function postToChat(station: string, post: ChatPost) {
  const targets = listeners.get(station);
  if (targets?.size) targets.forEach((listener) => listener([post]));
  else queued.set(station, [...(queued.get(station) ?? []), post].slice(-20));
}

export function listenChat(station: string, listener: Listener) {
  const targets = listeners.get(station) ?? new Set<Listener>();
  targets.add(listener);
  listeners.set(station, targets);
  const waiting = queued.get(station);
  if (waiting?.length) {
    queued.delete(station);
    listener(waiting);
  }
  return () => { targets.delete(listener); };
}
