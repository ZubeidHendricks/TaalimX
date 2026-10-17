package za.co.taalimx.app.ui.payment

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import za.co.taalimx.app.data.model.CheckoutDescriptor
import za.co.taalimx.app.ui.common.ErrorBox

/** Where the payment provider sent the user back to (matched by path, any host). */
data class CheckoutReturn(val path: String, val params: Map<String, String>) {
    val cancelled get() = path.endsWith("/payment-cancelled") || params["cancelled"] == "1"
}

private val RETURN_PATHS = listOf(
    "/parent/payment-success",
    "/parent/payment-cancelled",
    "/parent/payment-methods",
    "/parent/onboarding",
)

private fun asReturn(url: String?): CheckoutReturn? {
    val uri = url?.let { runCatching { Uri.parse(it) }.getOrNull() } ?: return null
    val path = uri.path ?: return null
    if (RETURN_PATHS.none { path.startsWith(it) }) return null
    val params = uri.queryParameterNames.associateWith { uri.getQueryParameter(it).orEmpty() }
    return CheckoutReturn(path, params)
}

private fun escapeHtml(s: String) = s
    .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    .replace("\"", "&quot;").replace("'", "&#39;")

/** PayFast expects a browser form POST; render one that submits itself. */
private fun autoSubmitForm(action: String, fields: Map<String, String>): String {
    val inputs = fields.entries.joinToString("\n") { (k, v) ->
        """<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">"""
    }
    return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body style="font-family:sans-serif;padding:24px">
          <p>Redirecting to secure payment…</p>
          <form id="pay" method="post" action="${escapeHtml(action)}">$inputs</form>
          <script>document.getElementById('pay').submit();</script>
        </body></html>
    """.trimIndent()
}

@OptIn(ExperimentalMaterial3Api::class)
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun CheckoutWebViewScreen(
    descriptor: CheckoutDescriptor?,
    onReturn: (CheckoutReturn) -> Unit,
    onClose: () -> Unit,
) {
    var loading by remember { mutableStateOf(true) }
    var finished by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Secure payment") },
                navigationIcon = {
                    IconButton(onClick = onClose) { Icon(Icons.Filled.Close, contentDescription = "Close payment") }
                },
                actions = { Icon(Icons.Outlined.Lock, contentDescription = "Secure connection", Modifier.padding(end = 16.dp)) },
            )
        },
    ) { padding ->
        if (descriptor == null) {
            ErrorBox("This payment session has expired. Please start again.", onRetry = onClose)
            return@Scaffold
        }
        Column(Modifier.padding(padding).fillMaxSize()) {
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            Box(Modifier.fillMaxSize()) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { context ->
                        WebView(context).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            webViewClient = object : WebViewClient() {
                                private fun intercept(url: String?): Boolean {
                                    val ret = asReturn(url) ?: return false
                                    if (!finished) {
                                        finished = true
                                        onReturn(ret)
                                    }
                                    return true
                                }

                                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                                    intercept(request.url.toString())

                                override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                                    if (intercept(url)) view.stopLoading() else loading = true
                                }

                                override fun onPageFinished(view: WebView, url: String?) {
                                    loading = false
                                }
                            }
                            when (descriptor.type) {
                                "form" -> loadDataWithBaseURL(
                                    descriptor.action,
                                    autoSubmitForm(descriptor.action.orEmpty(), descriptor.fields.orEmpty()),
                                    "text/html", "utf-8", null,
                                )
                                else -> loadUrl(descriptor.url.orEmpty())
                            }
                        }
                    },
                )
            }
        }
    }
}

