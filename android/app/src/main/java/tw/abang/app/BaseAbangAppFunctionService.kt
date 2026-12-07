package tw.abang.app

import android.app.PendingIntent
import android.content.Intent
import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionInvalidArgumentException
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint
import androidx.appfunctions.AppFunctionStringValueConstraint

/**
 * 阿幫的 Android AppFunctions（M16-03，ADR-0021 第 2 階段；對應 iOS 的 AbangIntents.swift）。
 *
 * 系統 AI（之後是 Gemini）叫得到阿幫：問阿幫、查詐騙、打開頁面、辦事要帶什麼、找有開的診所。
 * 跟 iOS 一樣只「把事情交給 App」：問題、可疑訊息、要開的頁面放進收件匣（AbangIntentInbox），
 * 回傳打開阿幫的 PendingIntent（明確指定 MainActivity、不可改），由呼叫的 AI 打開 App 後網頁接手
 * （public/js/app-intents.js 經 AbangSystem.takeIntent／intent 事件讀取）。
 * 這裡不打 API、不回工具結果：資料都在 App 裡照原本的流程查（core/ 唯一），防詐要經過防詐 agent 的完整判斷與護欄；
 * 導航、訂票、叫車仍要使用者在 App 裡確認（ADR-0011）。
 *
 * KSP 依這個類別產生 AbangAppFunctionService（AndroidManifest.xml 註冊、只在 Android 16 以上啟用）與 assets 的功能說明 XML。
 */
@RequiresApi(36)
@AppFunctionServiceEntryPoint(
    serviceName = "AbangAppFunctionService",
    appFunctionXmlFileName = "abang_app_functions",
)
abstract class BaseAbangAppFunctionService : AppFunctionService() {
    /**
     * 把一句話交給阿幫（台灣的大眾交通與生活助手）：怎麼去、公車多久到、天氣、藥局、垃圾車、發票……
     * Hand a question to Abang, a Taiwan transit and daily-life assistant; Abang answers inside the app.
     *
     * @param question 使用者想問阿幫的話，照使用者原本的說法（繁體中文或英文，最多 500 字）。
     * @return 打開阿幫、接著回答這個問題的畫面。請打開它，阿幫會在 App 裡查真實資料後回答。
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun askAbang(question: String): PendingIntent = handoff("ask", question)

    /**
     * 把可疑的簡訊、網址或電話號碼交給阿幫的防詐，比對 165 的詐騙手法。
     * Check a suspicious text message, link, or phone number with Abang's anti-fraud helper (Taiwan 165 data).
     *
     * @param message 可疑的訊息原文（簡訊、網址或電話號碼，最多 500 字）。不要先改寫或摘要。
     * @return 打開阿幫防詐、接著判斷這則訊息的畫面。請打開它，判斷結果在 App 裡。
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun checkScam(message: String): PendingIntent = handoff("scam", message)

    /**
     * 直接打開阿幫的某一頁。
     * Open a page in Abang: nearby buses and YouBike, weather, reminders, anti-fraud, or the invoice lottery.
     *
     * @param page 要打開的頁面：nearby（附近公車與 YouBike）、weather（天氣）、reminders（提醒）、antifraud（防詐）、invoice（發票對獎）。
     * @return 打開阿幫那一頁的畫面。
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun openAbangPage(
        @AppFunctionStringValueConstraint(enumValues = ["nearby", "weather", "reminders", "antifraud", "invoice"])
        page: String,
    ): PendingIntent {
        if (page !in PAGES) throw AppFunctionInvalidArgumentException("沒有這一頁：請用 nearby、weather、reminders、antifraud 或 invoice")
        return handoff("page", page)
    }

    /**
     * 問阿幫去政府辦事要帶什麼：換身分證、健保卡補辦、戶籍謄本、敬老卡……（我的E政府申辦服務資料）
     * Ask Abang what to bring for a Taiwan government errand, such as renewing an ID card.
     *
     * @param thing 要辦的事，例如「換身分證」「健保卡補辦」（最多 40 字）。
     * @return 打開阿幫、接著查要帶什麼的畫面。
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun govServiceInfo(thing: String): PendingIntent {
        val t = clean(thing, 40)
        return handoff("ask", "${t}要帶什麼")
    }

    /**
     * 找附近現在有登記看診的診所（健保署資料；時段是登記的，出門前先打電話）。用手機位置查，不用帶參數。
     * Find clinics near the user that are registered as open now (Taiwan NHI data).
     *
     * @return 打開阿幫、接著找附近診所的畫面。
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun findOpenClinic(): PendingIntent = handoff("ask", "附近現在有開的診所")

    private fun handoff(kind: String, text: String): PendingIntent {
        AbangIntentInbox.put(this, kind, if (kind == "page") text else clean(text, 500)) // 問阿幫一輪最多 500 字
        val open = Intent(this, MainActivity::class.java)
            .setAction(AbangIntentInbox.ACTION_OPEN)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** 拿掉控制字元、頭尾空白，最多 max 個字；空的就請 AI 先問清楚 */
    private fun clean(text: String, max: Int): String {
        val t = text.replace(Regex("[\\p{Cc}\\p{Cf}]"), " ").trim()
        if (t.isEmpty()) throw AppFunctionInvalidArgumentException("內容是空的：請先問使用者想問什麼")
        val end = if (t.codePointCount(0, t.length) > max) t.offsetByCodePoints(0, max) else t.length
        return t.substring(0, end)
    }

    private companion object {
        val PAGES = setOf("nearby", "weather", "reminders", "antifraud", "invoice")
    }
}
