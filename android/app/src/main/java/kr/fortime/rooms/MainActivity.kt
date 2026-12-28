package kr.fortime.rooms

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/** 웹 화면을 그대로 보여 주고, 웹이 할 수 없는 건강 앱 읽기만 대신합니다 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private val health by lazy { Health(this) }
    private var page: JavaScriptReplyProxy? = null
    private var asking: CompletableDeferred<Unit>? = null
    private val ask = registerForActivityResult(PermissionController.createRequestPermissionResultContract(Health.PROVIDER)) { asking?.complete(Unit) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        web = WebView(this)
        val frame = FrameLayout(this).apply { setBackgroundColor(0xFFFFFFFF.toInt()); addView(web) }
        setContentView(frame)
        WindowCompat.getInsetsController(window, frame).isAppearanceLightStatusBars = true
        ViewCompat.setOnApplyWindowInsetsListener(frame) { v, i ->
            val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom); WindowInsetsCompat.CONSUMED
        }
        web.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false; userAgentString = "$userAgentString forTimeApp/2" }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.webViewClient = Client()
        // 통로는 우리 주소에서만 열립니다. 카카오 로그인 화면 등 다른 주소는 건강 기록을 요청할 수 없습니다
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "ForTimeNative", setOf(BuildConfig.SITE)) { _, message, _, main, reply ->
                if (main) { page = reply; message.data?.let { answer(it, reply) } }
            }
        }
        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack()) web.goBack() else finish() }
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(start(intent))
    }

    private fun start(i: Intent) = BuildConfig.SITE + if (i.action == "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" || i.action == "android.intent.action.VIEW_PERMISSION_USAGE") "/privacy" else "/"

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); val to = start(intent); if (to.endsWith("/privacy")) web.loadUrl(to) }
    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); web.saveState(out) }
    override fun onResume() { super.onResume(); runCatching { page?.postMessage("{\"event\":\"resume\"}") } }
    // 화면이 꺼진 것(off)과 다른 앱으로 넘어간 것을 구분해 웹에 알립니다. 공부 타이머가 이 값으로 멈출지 정합니다
    override fun onPause() {
        val off = !(getSystemService(POWER_SERVICE) as PowerManager).isInteractive
        runCatching { page?.postMessage("{\"event\":\"leave\",\"off\":$off}") }
        CookieManager.getInstance().flush(); super.onPause()
    }
    override fun onDestroy() { asking?.complete(Unit); (web.parent as? FrameLayout)?.removeView(web); web.destroy(); super.onDestroy() }

    private fun answer(text: String, reply: JavaScriptReplyProxy) {
        val q = runCatching { JSONObject(text) }.getOrNull() ?: return
        lifecycleScope.launch {
            val a = JSONObject().put("id", q.optInt("id"))
            try {
                val metric = q.optString("metric")
                when (q.optString("cmd")) {
                    "status" -> a.put("state", health.state()).put("granted", health.granted(metric))
                    "allow" -> { asking?.complete(Unit); val wait = CompletableDeferred<Unit>().also { asking = it }; ask.launch(health.needs(metric)); wait.await(); a.put("granted", health.granted(metric)) }
                    "awake" -> if (q.optBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    "install" -> open("market://details?id=${Health.PROVIDER}".toUri())
                    "read" -> a.put("days", JSONArray().apply { health.read(metric, LocalDate.parse(q.getString("from")), LocalDate.parse(q.getString("to"))).forEach { (day, n) -> put(JSONObject().put("day", day).put("amount", n)) } })
                    else -> a.put("error", "모르는 요청이에요")
                }
            } catch (e: Exception) { a.put("error", "건강 앱 기록을 읽지 못했어요") }
            runCatching { reply.postMessage(a.toString()) }
        }
    }

    private fun open(uri: Uri) { try { startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { } }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            if (uri.scheme == "https" && (uri.toString().startsWith(BuildConfig.SITE + "/") || uri.host.orEmpty().let { it == "kakao.com" || it.endsWith(".kakao.com") || it == "nid.naver.com" })) return false
            if (!request.isForMainFrame) return false
            if (uri.scheme == "intent") {
                // 카카오톡으로 로그인: 카카오톡만 열 수 있게 좁힙니다
                val i = runCatching { Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) }.getOrNull() ?: return true
                i.component = null; i.selector = null; i.setPackage("com.kakao.talk"); i.flags = i.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION).inv()
                try { startActivity(i) } catch (_: Exception) { i.getStringExtra("browser_fallback_url")?.takeIf { it.startsWith("https://") }?.let { f -> if (f.toUri().host.orEmpty().endsWith(".kakao.com")) view.loadUrl(f) else open(f.toUri()) } }
                return true
            }
            if (uri.scheme in setOf("https", "http", "market", "mailto")) open(uri)
            return true
        }
    }
}
