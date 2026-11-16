// 後台 PWA：負責安裝提示（install/activate）+ 接收 Web Push 並顯示通知
// （push/notificationclick，階段C新增，見下方）。
//
// 刻意不做任何快取（沒有 fetch 事件監聽、沒有 cache storage）——後台是
// 管理工具，每次都要抓到最新資料，不適合離線快取，避免管理員看到舊資料。
// skipWaiting/clients.claim() 只是讓每次部署後新版 SW 盡快生效，跟快取
// 邏輯無關。

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// 階段C：新訂單／取消訂單的手機推播。payload 是伺服器端 sendAdminPush()
// 送出的 JSON 字串（見 src/lib/push/send.ts），只有 type/title/body/url/tag
// 五個欄位，不含任何個資。tag 帶訂單編號（order-created-{訂單編號}／
// order-cancelled-{訂單編號}，見 order-notifications.ts），每張訂單各自
// 一個 tag，不會互相取代；沒有設定 renotify（預設 false），不同 tag
// 本來就會各自顯示、各自震動一次，不需要另外開 renotify。新訂單用長一點
// 的震動模式、取消用短震動，這個判斷看 type，不是看 tag。
self.addEventListener("push", (event) => {
  let payload = { title: "小企鵝後台", body: "", url: "/backend", tag: "admin-generic", type: "generic" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // payload 不是預期的 JSON 格式就用上面的預設值顯示，不讓整個 push 事件失敗
  }

  const isOrderCreated = payload.type === "order_created";
  const vibrate = isOrderCreated ? [200, 100, 200, 100, 200] : [120];

  // 診斷用防呆：如果帶 vibrate/actions/data 這些選項的 showNotification
  // 在某些手機上失敗（例如系統對某個欄位格式挑剔），不要整個通知都不顯示
  // ——retry 一次只帶 title/body 兩個最單純的欄位，盡量讓使用者至少看到
  // 有通知進來。
  event.waitUntil(
    self.registration
      .showNotification(payload.title || "小企鵝後台", {
        body: payload.body || "",
        tag: payload.tag || "admin-generic",
        vibrate,
        data: { url: payload.url || "/backend" },
        actions: [{ action: "view", title: "查看訂單" }],
      })
      .catch((error) => {
        console.error("showNotification 失敗，退回最簡參數重試", error);
        return self.registration.showNotification(payload.title || "小企鵝後台", {
          body: payload.body || "",
        });
      }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/backend";

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.includes("/backend") && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(targetUrl);
          return;
        }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
