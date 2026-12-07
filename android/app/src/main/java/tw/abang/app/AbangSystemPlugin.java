package tw.abang.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 系統功能（外掛名 AbangSystem）。只開系統畫面，不讀、不改任何設定或資料；最後一步都由使用者在系統畫面上確認。
 * - openSettings（S1c）：定位權限被拒絕時開本 App 的設定頁，定位服務關閉時開系統的定位設定。JS 端：public/js/location-help.js
 * - addCalendarEvent（ADR-0021）：開行事曆 App 的新增行程畫面（ACTION_INSERT），使用者按儲存才寫入；不需要行事曆權限，阿幫不讀行事曆。
 *   Android 拿不到使用者有沒有按儲存，所以回 opened。
 * - share（ADR-0021）：開系統分享選單（ACTION_SEND chooser），使用者自己選對象。
 *   JS 端：public/js/device-actions.js（內容由 core/device-actions.js 產生，不經模型）
 * - appearance（ADR-0024）：手機現在是不是深色模式（只讀）。Android WebView 的 prefers-color-scheme 不會跟著手機深色模式，
 *   所以由這裡告訴網頁；手機切換深淺色時送 appearance 事件。JS 端：public/js/theme.js
 * - setTodayWidget（2026-11-28）：首頁「今天」卡算好的幾句存給主畫面小工具「阿幫・今天」（AbangTodayWidget），只在打開 App 時更新。
 *   JS 端：public/js/today-widget.js
 * - takeIntent／intent 事件（M16-03，ADR-0021）：Android AppFunctions（BaseAbangAppFunctionService）交給 App 的事，
 *   拿了就清掉（AbangIntentInbox）。與 iOS 同名同格式。JS 端：public/js/app-intents.js
 */
@CapacitorPlugin(name = "AbangSystem")
public class AbangSystemPlugin extends Plugin {
    @Override
    public void load() {
        AbangIntentInbox.onPosted = () -> notifyListeners("intent", new JSObject());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && AbangIntentInbox.ACTION_OPEN.equals(intent.getAction())) notifyListeners("intent", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        AbangIntentInbox.onPosted = null;
        super.handleOnDestroy();
    }

    @PluginMethod
    public void takeIntent(PluginCall call) {
        call.resolve(AbangIntentInbox.take(getContext()));
    }

    private static boolean isDark(android.content.res.Configuration c) {
        return (c.uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }

    @PluginMethod
    public void appearance(PluginCall call) {
        JSObject r = new JSObject();
        r.put("dark", isDark(getContext().getResources().getConfiguration()));
        call.resolve(r);
    }

    @Override
    protected void handleOnConfigurationChanged(android.content.res.Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        JSObject r = new JSObject();
        r.put("dark", isDark(newConfig));
        notifyListeners("appearance", r);
    }

    @PluginMethod
    public void setTodayWidget(PluginCall call) {
        android.content.SharedPreferences.Editor e = getContext().getSharedPreferences(AbangTodayWidget.PREFS, android.content.Context.MODE_PRIVATE).edit();
        for (String k : new String[] { "title", "kind", "say", "tip1", "tip2", "updated" }) {
            String v = call.getString(k, "");
            e.putString(k, v == null ? "" : (v.length() > 120 ? v.substring(0, 120) : v)); // 小工具只放短句
        }
        e.apply();
        AbangTodayWidget.refresh(getContext());
        call.resolve();
    }

    /** 「放到主畫面」：系統畫面上使用者按「新增」才放（Android 8 以上、桌面 App 支援時）；回 { supported } */
    @PluginMethod
    public void pinTodayWidget(PluginCall call) {
        JSObject r = new JSObject();
        android.appwidget.AppWidgetManager m = android.appwidget.AppWidgetManager.getInstance(getContext());
        boolean ok = android.os.Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported();
        if (ok) ok = m.requestPinAppWidget(new android.content.ComponentName(getContext(), AbangTodayWidget.class), null, null);
        r.put("supported", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String target = call.getString("target", "app");
        Intent intent = "location".equals(target)
            ? new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        try {
            getActivity().startActivity(intent); // 用 Activity 開：按返回回到阿幫
            call.resolve();
        } catch (Exception e) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS)); // 少數機型（Go、TV）沒有定位設定頁
                call.resolve();
            } catch (Exception e2) {
                call.reject("無法開啟設定");
            }
        }
    }

    @PluginMethod
    public void addCalendarEvent(PluginCall call) {
        String title = call.getString("title");
        // 毫秒時間戳記從 JS 過來是整數（JSON 裡是 Long），call.getDouble 只認 Double 會拿到 null：直接從資料讀數字（2026-11-27 Pixel 實測）
        double start = call.getData().optDouble("start", Double.NaN);
        double end = call.getData().optDouble("end", Double.NaN);
        if (title == null || title.isEmpty() || Double.isNaN(start) || Double.isNaN(end) || end <= start || end - start > 24 * 3600 * 1000d) {
            call.reject("行程資料不完整", "invalid");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (long) end)
            .putExtra(CalendarContract.Events.TITLE, title);
        String location = call.getString("location");
        String notes = call.getString("notes");
        if (location != null) intent.putExtra(CalendarContract.Events.EVENT_LOCATION, location);
        if (notes != null) intent.putExtra(CalendarContract.Events.DESCRIPTION, notes);
        try {
            getActivity().startActivity(intent);
            JSObject r = new JSObject();
            r.put("opened", true);
            call.resolve(r);
        } catch (ActivityNotFoundException e) {
            call.reject("找不到行事曆 App", "no-app");
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty()) {
            call.reject("沒有要分享的內容", "invalid");
            return;
        }
        String url = call.getString("url");
        if (url != null && url.startsWith("https://")) text = text + "\n" + url; // 只收 https
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        String title = call.getString("title");
        if (title != null) send.putExtra(Intent.EXTRA_SUBJECT, title);
        try {
            getActivity().startActivity(Intent.createChooser(send, title != null ? title : "分享"));
            JSObject r = new JSObject();
            r.put("opened", true);
            call.resolve(r);
        } catch (ActivityNotFoundException e) {
            call.reject("沒有可以分享的 App", "no-app");
        }
    }
}
