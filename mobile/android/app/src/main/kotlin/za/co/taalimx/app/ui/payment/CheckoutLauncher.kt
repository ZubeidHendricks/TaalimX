package za.co.taalimx.app.ui.payment

import androidx.navigation.NavController
import za.co.taalimx.app.data.AppContainer
import za.co.taalimx.app.data.CheckoutPurpose
import za.co.taalimx.app.data.PendingCheckout
import za.co.taalimx.app.data.model.CheckoutDescriptor

const val CHECKOUT_ROUTE = "checkout"

/** Stores the descriptor for the WebView screen and opens it. */
fun NavController.openCheckout(container: AppContainer, descriptor: CheckoutDescriptor, purpose: CheckoutPurpose) {
    container.pendingCheckout = PendingCheckout(descriptor, purpose)
    navigate(CHECKOUT_ROUTE)
}
