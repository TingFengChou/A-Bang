package tw.abang.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;

/**
 * 系統 AI 交給 App 的事（M16-03，對應 iOS AbangIntents.swift 的 AbangIntentInbox）：AppFunctions 放進來，
 * App 打開或回到前景時由網頁經 AbangSystem.takeIntent 拿走。只存最後一筆；拿了就清掉；超過 10 分鐘的不算；
 * 拿過的（時間不比上次新）不做第二次。只放在本機 SharedPreferences，不上傳。
 */
final class AbangIntentInbox {
    static final String ACTION_OPEN = "tw.abang.app.action.OPEN_HANDOFF";
    private static final String PREFS = "abang_intent";
    private static final long MAX_AGE_MS = 10 * 60 * 1000L;

    /** App 開著時（外掛載入後）通知網頁去拿；在主執行緒呼叫 */
    static volatile Runnable onPosted;

    private AbangIntentInbox() {}

    static synchronized void put(Context c, String kind, String text) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("kind", kind)
            .putString("text", text)
            .putLong("at", System.currentTimeMillis())
            .commit(); // 馬上寫好：AI 接著就會打開 App
        Runnable r = onPosted;
        if (r != null) new Handler(Looper.getMainLooper()).post(r);
    }

    static synchronized JSObject take(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String kind = p.getString("kind", null), text = p.getString("text", null);
        long at = p.getLong("at", 0), takenAt = p.getLong("takenAt", 0);
        JSObject r = new JSObject();
        if (kind == null || text == null) return r;
        p.edit().remove("kind").remove("text").remove("at").putLong("takenAt", Math.max(at, takenAt)).commit();
        if (at <= takenAt || System.currentTimeMillis() - at > MAX_AGE_MS) return r;
        r.put("kind", kind);
        r.put("text", text);
        return r;
    }
}
