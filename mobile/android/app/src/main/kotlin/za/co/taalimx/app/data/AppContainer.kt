package za.co.taalimx.app.data

import android.content.Context
import za.co.taalimx.app.data.api.ApiClient
import za.co.taalimx.app.data.model.CheckoutDescriptor

/** What a WebView checkout is for, so the app knows what to do when the provider sends the user back. */
sealed interface CheckoutPurpose {
    data class Prepay(val classId: Int) : CheckoutPurpose
    data object SaveCard : CheckoutPurpose
}

data class PendingCheckout(val descriptor: CheckoutDescriptor, val purpose: CheckoutPurpose)

/** Manual dependency container (no DI framework). */
class AppContainer(context: Context) {
    val tokenStore = TokenStore(context)
    private val api = ApiClient.create(tokenStore)
    val repository = TaalimXRepository(api, tokenStore)

    /** Hand-off from the screen that starts a checkout to the WebView screen. */
    var pendingCheckout: PendingCheckout? = null
}
