package za.co.taalimx.app.ui.payment

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.HourglassTop
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.util.formatMoney

private enum class Outcome { Checking, Paid, StillProcessing, Failed }

/**
 * After the provider returns: PayPal needs a server-side capture; PayFast and Stripe
 * confirm by webhook, so we poll /api/checkout/status until the payment is completed.
 */
@Composable
fun PaymentResultScreen(classId: Int, paypalOrderId: String?, onDone: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    var outcome by remember { mutableStateOf(Outcome.Checking) }
    var amount by remember { mutableStateOf<Double?>(null) }
    var currency by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(classId) {
        if (paypalOrderId != null) {
            repo.capturePayPal(paypalOrderId).onFailure {
                error = it.message
                outcome = Outcome.Failed
                return@LaunchedEffect
            }
        }
        repeat(15) {
            repo.paymentStatus(classId).onSuccess { s ->
                amount = s.amount
                currency = s.currency
                when (s.status) {
                    "completed" -> { outcome = Outcome.Paid; return@LaunchedEffect }
                    "failed", "cancelled" -> { outcome = Outcome.Failed; return@LaunchedEffect }
                }
            } // 404 = payment row not visible yet: keep polling
            delay(2000)
        }
        outcome = Outcome.StillProcessing
    }

    Column(
        Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        when (outcome) {
            Outcome.Checking -> {
                CircularProgressIndicator()
                Spacer(Modifier.height(16.dp))
                Text("Confirming your payment…", style = MaterialTheme.typography.titleMedium)
            }
            Outcome.Paid -> {
                Icon(Icons.Outlined.CheckCircle, null, Modifier.size(64.dp), tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.height(16.dp))
                Text("Payment received", style = MaterialTheme.typography.headlineMedium)
                Text(
                    "${formatMoney(amount, currency)} paid. Your class is confirmed — join it from My classes when it starts.",
                    textAlign = TextAlign.Center,
                )
            }
            Outcome.StillProcessing -> {
                Icon(Icons.Outlined.HourglassTop, null, Modifier.size(64.dp), tint = MaterialTheme.colorScheme.secondary)
                Spacer(Modifier.height(16.dp))
                Text("Still processing", style = MaterialTheme.typography.headlineMedium)
                Text(
                    "The payment provider hasn't confirmed yet. This usually takes a minute — check My classes shortly.",
                    textAlign = TextAlign.Center,
                )
            }
            Outcome.Failed -> {
                Icon(Icons.Outlined.ErrorOutline, null, Modifier.size(64.dp), tint = MaterialTheme.colorScheme.error)
                Spacer(Modifier.height(16.dp))
                Text("Payment didn't go through", style = MaterialTheme.typography.headlineMedium)
                Text(error ?: "No money was taken. You can try again from My classes.", textAlign = TextAlign.Center)
            }
        }
        if (outcome != Outcome.Checking) {
            Spacer(Modifier.height(24.dp))
            PrimaryButton("Go to my classes", onClick = onDone)
        }
    }
}
